import { and, db, desc, eq, inArray, isNull, ne } from "void/db";
import * as schema from "../../../db/schema";
import { hasJapaneseText, needsJapaneseTitle } from "../../shared/language";
import { translateArticleHtml } from "../llm/gemini";
import { extractArticleContent } from "../reader/extractor";
import { sanitizeReaderHtml } from "../reader/sanitize";
import type { ArticleRow } from "./backfill";

export interface PrefetchSummary {
  attempted: number;
  extracted: number;
  translated: number;
  skippedDueToBudget: number;
}

export async function runWithConcurrency<T>(params: {
  items: T[];
  concurrency: number;
  timeBudgetMs: number;
  worker: (item: T, remainingMs: number) => Promise<void>;
}): Promise<{ processed: number; skippedDueToBudget: number }> {
  const limit = Math.max(1, Math.min(params.concurrency, params.items.length));
  const deadline = Date.now() + Math.max(1_000, params.timeBudgetMs);
  let nextIndex = 0;
  let processed = 0;
  let skippedDueToBudget = 0;

  const runners = Array.from({ length: limit }, async () => {
    while (true) {
      const idx = nextIndex++;
      if (idx >= params.items.length) return;
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 1_500) {
        skippedDueToBudget++;
        continue;
      }
      processed++;
      try {
        await params.worker(params.items[idx]!, remainingMs);
      } catch {
        // Individual item failures must never abort the rest of the batch
      }
    }
  });

  await Promise.all(runners);
  return { processed, skippedDueToBudget };
}

/**
 * Pre-extract full text (Readability/RSS) and pre-translate English articles
 * into Japanese via gemini-2.5-flash, persisting results to D1 so opening the
 * Reader is instantaneous.
 */
export async function prefetchPendingEnglishArticles(params: {
  apiKey?: string;
  priorityIds?: string[];
  maxArticles?: number;
  concurrency?: number;
  timeBudgetMs?: number;
  fetcher?: typeof fetch;
}): Promise<PrefetchSummary> {
  const trimmedKey = params.apiKey?.trim() || "";
  if (!trimmedKey) {
    return {
      attempted: 0,
      extracted: 0,
      translated: 0,
      skippedDueToBudget: 0,
    };
  }

  const maxArticles = params.maxArticles ?? 15;
  const concurrency = params.concurrency ?? 3;
  const timeBudgetMs = params.timeBudgetMs ?? 30_000;

  // Fetch active English articles that do not yet have a cached Japanese translation
  // and have not already fallen back during extraction.
  const candidates: ArticleRow[] = await db
    .select()
    .from(schema.articles)
    .where(
      and(
        eq(schema.articles.language, "en"),
        inArray(schema.articles.status, ["unread", "saved"]),
        isNull(schema.articles.translatedHtml),
        ne(schema.articles.contentStatus, "fallback"),
      ),
    )
    .orderBy(desc(schema.articles.collectedAt))
    .limit(Math.max(maxArticles * 2, 30));

  if (candidates.length === 0) {
    return {
      attempted: 0,
      extracted: 0,
      translated: 0,
      skippedDueToBudget: 0,
    };
  }

  const prioritySet = new Set(params.priorityIds ?? []);
  const ordered = [
    ...candidates.filter((row) => prioritySet.has(row.id)),
    ...candidates.filter((row) => !prioritySet.has(row.id)),
  ].slice(0, maxArticles);

  let extractedCount = 0;
  let translatedCount = 0;

  const { processed, skippedDueToBudget } = await runWithConcurrency({
    items: ordered,
    concurrency,
    timeBudgetMs,
    worker: async (row, remainingMs) => {
      let contentHtml = row.contentHtml;
      let contentStatus = row.contentStatus;

      if (contentStatus === "pending") {
        const extracted = await extractArticleContent({
          url: row.url,
          rssContentHtml: row.rssContentHtml,
          fetcher: params.fetcher,
        });
        contentHtml = extracted.contentHtml;
        contentStatus = extracted.status;
        if (extracted.status === "extracted") {
          extractedCount++;
        }
        await db
          .update(schema.articles)
          .set({
            contentStatus: extracted.status,
            contentHtml: extracted.contentHtml,
            contentText: extracted.contentText,
          })
          .where(eq(schema.articles.id, row.id));
      }

      if (!contentHtml || contentStatus !== "extracted") {
        return;
      }

      const translationTimeoutMs = Math.min(20_000, Math.max(4_000, remainingMs - 1_000));
      const translated = await translateArticleHtml({
        apiKey: trimmedKey,
        title: row.originalTitle,
        contentHtml,
        timeoutMs: translationTimeoutMs,
        fetcher: params.fetcher,
      });

      const safeHtml = sanitizeReaderHtml(translated.translatedHtml, row.url);
      if (!safeHtml.trim()) {
        return;
      }

      const shouldUpdateTitle =
        needsJapaneseTitle(row) &&
        Boolean(translated.titleJa) &&
        hasJapaneseText(translated.titleJa);

      await db
        .update(schema.articles)
        .set({
          translatedHtml: safeHtml,
          ...(shouldUpdateTitle ? { titleJa: translated.titleJa } : {}),
        })
        .where(eq(schema.articles.id, row.id));

      translatedCount++;
    },
  });

  return {
    attempted: processed,
    extracted: extractedCount,
    translated: translatedCount,
    skippedDueToBudget,
  };
}
