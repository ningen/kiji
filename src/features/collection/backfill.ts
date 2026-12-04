import { db, eq } from "void/db";
import * as schema from "../../../db/schema";
import {
  hasJapaneseText,
  needsJapaneseSummary,
  needsJapaneseTitle,
} from "../../shared/language";
import {
  summarizeSelectedArticles,
  translateArticleTitlesToJa,
} from "../llm/gemini";

export type ArticleRow = typeof schema.articles.$inferSelect;

/**
 * Best-effort backfill of Japanese titles (and summaries when originally
 * inserted by non-LLM fallback) for existing D1 articles.
 * Never throws so feed/saved/collect endpoints stay resilient.
 */
export async function backfillJapaneseArticles(params: {
  rows: ArticleRow[];
  apiKey?: string;
  interestProfile?: string;
  fetcher?: typeof fetch;
  maxCount?: number;
}): Promise<{ rows: ArticleRow[]; updatedCount: number }> {
  const trimmedKey = params.apiKey?.trim() || "";
  if (!trimmedKey || params.rows.length === 0) {
    return { rows: params.rows, updatedCount: 0 };
  }

  const maxCount = params.maxCount ?? 15;
  const targets = params.rows
    .filter((row) => needsJapaneseTitle(row))
    .slice(0, maxCount);

  if (targets.length === 0) {
    return { rows: params.rows, updatedCount: 0 };
  }

  const fullSummaryTargets = targets.filter((row) =>
    needsJapaneseSummary({ language: row.language, summaryJa: row.summaryJa }),
  );
  const titleOnlyTargets = targets.filter(
    (row) =>
      !needsJapaneseSummary({
        language: row.language,
        summaryJa: row.summaryJa,
      }),
  );

  const patchMap = new Map<
    string,
    { titleJa: string; summaryJa?: string; whyJa?: string }
  >();

  if (fullSummaryTargets.length > 0) {
    try {
      const summarized = await summarizeSelectedArticles({
        apiKey: trimmedKey,
        interestProfile: params.interestProfile ?? "ソフトウェアエンジニアリング・技術全般",
        articles: fullSummaryTargets.map((row, idx) => ({
          idx,
          sourceName: row.sourceName,
          title: row.originalTitle,
          snippet: row.contentText?.slice(0, 500) || row.summaryJa,
          language: row.language === "ja" ? "ja" : "en",
        })),
        fetcher: params.fetcher,
      });

      for (const item of summarized) {
        const row = fullSummaryTargets[item.idx];
        if (!row) continue;
        const nextTitle = item.titleJa.trim();
        const nextSummary = item.summaryJa.trim();
        const nextWhy = item.whyJa.trim();
        if (nextTitle && hasJapaneseText(nextTitle)) {
          patchMap.set(row.id, {
            titleJa: nextTitle,
            ...(nextSummary ? { summaryJa: nextSummary } : {}),
            ...(nextWhy ? { whyJa: nextWhy } : {}),
          });
        }
      }
    } catch {
      // Keep quiet on Gemini errors; original titles remain intact
    }
  }

  if (titleOnlyTargets.length > 0) {
    try {
      const translated = await translateArticleTitlesToJa({
        apiKey: trimmedKey,
        articles: titleOnlyTargets.map((row, idx) => ({
          idx,
          sourceName: row.sourceName,
          title: row.originalTitle,
          summary: row.summaryJa,
        })),
        fetcher: params.fetcher,
      });

      for (const item of translated) {
        const row = titleOnlyTargets[item.idx];
        if (!row) continue;
        const nextTitle = item.titleJa.trim();
        if (nextTitle && hasJapaneseText(nextTitle)) {
          patchMap.set(row.id, { titleJa: nextTitle });
        }
      }
    } catch {
      // Keep quiet on Gemini errors; original titles remain intact
    }
  }

  if (patchMap.size === 0) {
    return { rows: params.rows, updatedCount: 0 };
  }

  let updatedCount = 0;
  for (const [id, patch] of patchMap.entries()) {
    try {
      await db
        .update(schema.articles)
        .set(patch)
        .where(eq(schema.articles.id, id));
      updatedCount++;
    } catch {
      // Ignore transient DB write failure for individual backfill item
    }
  }

  const updatedRows = params.rows.map((row) => {
    const patch = patchMap.get(row.id);
    return patch ? { ...row, ...patch } : row;
  });

  return { rows: updatedRows, updatedCount };
}
