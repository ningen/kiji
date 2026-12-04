import { db, desc, eq, inArray } from "void/db";
import * as schema from "../../../db/schema";
import type { CollectResultDto } from "../../shared/types";
import {
  DEFAULT_PROFILE_ID,
  ensureSeeded,
  getProfileRow,
  getSourcesList,
} from "../../server/bootstrap";
import {
  filterAndTagCandidates,
  summarizeSelectedArticles,
} from "../llm/gemini";
import { computePersonalizedScore } from "../personalization/scoring";
import { backfillJapaneseArticles } from "./backfill";
import {
  fetchAllEnabledCandidates,
  type RawCandidateArticle,
} from "./fetchers";
import { prefetchPendingEnglishArticles } from "./prefetch";

async function hashUrl(url: string): Promise<string> {
  const bytes = new TextEncoder().encode(url);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fallbackTagsForSource(sourceId: string): string[] {
  switch (sourceId) {
    case "hn":
      return ["Engineering", "Tech"];
    case "hatena":
      return ["Tech", "Web"];
    case "zenn":
      return ["Dev", "Engineering"];
    case "official_infra":
      return ["Backend", "Cloudflare"];
    case "official_design":
      return ["Design", "Architecture"];
    case "github_trending":
      return ["OSS", "Dev"];
    default:
      return ["Tech"];
  }
}

export async function runCollectionPipeline(params: {
  geminiApiKey?: string;
  targetCount?: number;
  fetcher?: typeof fetch;
  prefetchMode?: "sync" | "background" | "none";
  waitUntil?: (promise: Promise<unknown>) => void;
}): Promise<CollectResultDto> {
  await ensureSeeded();

  const targetCount = params.targetCount ?? 15;
  const prefetchMode = params.prefetchMode ?? "sync";
  const now = new Date().toISOString();

  const triggerPrefetch = async (apiKey: string, priorityIds: string[]) => {
    if (!apiKey || prefetchMode === "none") return;

    if (prefetchMode === "background" && params.waitUntil) {
      params.waitUntil(
        prefetchPendingEnglishArticles({
          apiKey,
          priorityIds,
          maxArticles: 15,
          concurrency: 3,
          timeBudgetMs: 45_000,
          fetcher: params.fetcher,
        }).catch(() => undefined),
      );
      return;
    }

    await prefetchPendingEnglishArticles({
      apiKey,
      priorityIds,
      maxArticles: prefetchMode === "sync" ? 15 : 6,
      concurrency: 3,
      timeBudgetMs: prefetchMode === "sync" ? 55_000 : 18_000,
      fetcher: params.fetcher,
    });
  };
  const [profileRow, sourceList, tagWeightRows, existingUrlRows] =
    await Promise.all([
      getProfileRow(),
      getSourcesList(),
      db.select().from(schema.tagWeights),
      db.select({ url: schema.articles.url }).from(schema.articles),
    ]);

  const enabledSourceIds = new Set(
    sourceList.filter((s) => s.enabled).map((s) => s.id),
  );
  const sourceWeightMap = new Map(sourceList.map((s) => [s.id, s.weight]));
  const tagWeights: Record<string, number> = {};
  for (const row of tagWeightRows) {
    tagWeights[row.tag] = row.weight;
  }
  const existingUrls = new Set(existingUrlRows.map((r) => r.url));

  // 1. Fetch fresh candidates from all enabled sources
  const rawCandidates = await fetchAllEnabledCandidates(
    enabledSourceIds,
    params.fetcher,
  );
  const freshCandidates = rawCandidates.filter((c) => !existingUrls.has(c.url));

  const trimmedKey = params.geminiApiKey?.trim() || "";
  let usedGemini = false;

  if (freshCandidates.length === 0) {
    if (trimmedKey) {
      const existingActive = await db
        .select()
        .from(schema.articles)
        .where(inArray(schema.articles.status, ["unread", "saved"]))
        .orderBy(desc(schema.articles.collectedAt))
        .limit(40);
      const backfilled = await backfillJapaneseArticles({
        rows: existingActive,
        apiKey: trimmedKey,
        interestProfile: profileRow.interestText,
        fetcher: params.fetcher,
        maxCount: 20,
      });
      if (backfilled.updatedCount > 0) {
        usedGemini = true;
      }
      await triggerPrefetch(trimmedKey, []);
    }

    await db
      .update(schema.profile)
      .set({ lastCollectedAt: now, updatedAt: now })
      .where(eq(schema.profile.id, DEFAULT_PROFILE_ID));

    return {
      fetchedCandidates: rawCandidates.length,
      selectedCount: 0,
      insertedCount: 0,
      usedGemini,
      lastCollectedAt: now,
    };
  }

  interface SelectedCandidate {
    idx: number;
    candidate: RawCandidateArticle;
    tags: string[];
    score: number;
  }

  interface EnrichedArticle {
    candidate: RawCandidateArticle;
    titleJa: string;
    summaryJa: string;
    whyJa: string;
    tags: string[];
    score: number;
  }

  let selectedCandidates: SelectedCandidate[] = [];

  if (trimmedKey) {
    try {
      // Stage 1: Tier 1 (gemini-2.5-flash-lite) — filter & tag
      const filtered = await filterAndTagCandidates({
        apiKey: trimmedKey,
        interestProfile: profileRow.interestText,
        tagWeights,
        candidates: freshCandidates.map((c, idx) => ({
          idx,
          sourceName: c.sourceName,
          title: c.title,
          snippet: c.snippet,
          language: c.language,
        })),
        limit: targetCount,
        fetcher: params.fetcher,
      });

      selectedCandidates = filtered
        .filter((f) => f.idx >= 0 && f.idx < freshCandidates.length)
        .map((f) => {
          const candidate = freshCandidates[f.idx]!;
          const personalizedScore = computePersonalizedScore({
            baseRelevance: f.relevance,
            tags: f.tags,
            tagWeights,
            sourceWeight: sourceWeightMap.get(candidate.sourceId) ?? 0,
          });
          return {
            idx: f.idx,
            candidate,
            tags:
              f.tags.length > 0
                ? f.tags
                : fallbackTagsForSource(candidate.sourceId),
            score: personalizedScore,
          };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, targetCount);
    } catch {
      selectedCandidates = [];
    }
  }

  if (selectedCandidates.length === 0) {
    selectedCandidates = freshCandidates
      .slice(0, targetCount)
      .map((candidate, idx) => {
        const tags = fallbackTagsForSource(candidate.sourceId);
        const score = computePersonalizedScore({
          baseRelevance: Math.round(candidate.baseSignal * 70 + 20),
          tags,
          tagWeights,
          sourceWeight: sourceWeightMap.get(candidate.sourceId) ?? 0,
        });
        return { idx, candidate, tags, score };
      });
  }

  let enriched: EnrichedArticle[] = [];

  if (trimmedKey) {
    try {
      // Stage 2: Tier 2 (gemini-2.5-flash) — Japanese title, summary & 1-line why
      const summarized = await summarizeSelectedArticles({
        apiKey: trimmedKey,
        interestProfile: profileRow.interestText,
        articles: selectedCandidates.map((item) => ({
          idx: item.idx,
          sourceName: item.candidate.sourceName,
          title: item.candidate.title,
          snippet: item.candidate.snippet,
          language: item.candidate.language,
        })),
        fetcher: params.fetcher,
      });

      const summaryMap = new Map(summarized.map((s) => [s.idx, s]));

      enriched = selectedCandidates.map((item) => {
        const sum = summaryMap.get(item.idx);
        return {
          candidate: item.candidate,
          titleJa: sum?.titleJa?.trim() || item.candidate.title,
          summaryJa:
            sum?.summaryJa?.trim() ||
            item.candidate.snippet.slice(0, 180) ||
            item.candidate.title,
          whyJa:
            sum?.whyJa?.trim() || `${item.candidate.sourceName} の注目記事`,
          tags: item.tags,
          score: item.score,
        };
      });

      usedGemini = true;
    } catch {
      // Fall back cleanly if Gemini call fails so the feed never breaks
      enriched = [];
    }
  }

  if (enriched.length === 0) {
    // Non-LLM fallback (when GEMINI_API_KEY is unset or upstream fails)
    enriched = selectedCandidates.map((item) => ({
      candidate: item.candidate,
      titleJa: item.candidate.title,
      summaryJa:
        item.candidate.snippet.slice(0, 180) || item.candidate.title,
      whyJa: `${item.candidate.sourceName} の新着ピックアップ`,
      tags: item.tags,
      score: item.score,
    }));
  }

  let insertedCount = 0;
  const insertedIds: string[] = [];
  for (const item of enriched) {
    const id = await hashUrl(item.candidate.url);
    try {
      await db
        .insert(schema.articles)
        .values({
          id,
          url: item.candidate.url,
          sourceId: item.candidate.sourceId,
          sourceName: item.candidate.sourceName,
          originalTitle: item.candidate.title,
          titleJa: item.titleJa,
          summaryJa: item.summaryJa,
          whyJa: item.whyJa,
          tagsJson: JSON.stringify(item.tags.slice(0, 3)),
          language: item.candidate.language,
          publishedAt: item.candidate.publishedAt,
          collectedAt: now,
          score: item.score,
          status: "unread",
          decidedAt: null,
          rssContentHtml: item.candidate.rssContentHtml,
          contentHtml: null,
          contentText: null,
          contentStatus: "pending",
          translatedHtml: null,
          deepCoreJa: null,
          deepTakeawayJa: null,
        })
        .onConflictDoNothing();
      insertedCount++;
      insertedIds.push(id);
    } catch {
      // ignore duplicate race
    }
  }

  if (trimmedKey) {
    // Backfill any previously stored unread/saved English articles lacking Japanese titles
    const existingActive = await db
      .select()
      .from(schema.articles)
      .where(inArray(schema.articles.status, ["unread", "saved"]))
      .orderBy(desc(schema.articles.collectedAt))
      .limit(40);
    await backfillJapaneseArticles({
      rows: existingActive,
      apiKey: trimmedKey,
      interestProfile: profileRow.interestText,
      fetcher: params.fetcher,
      maxCount: 20,
    });

    // Pre-extract and pre-translate English articles to Japanese for instant Reader opening
    await triggerPrefetch(trimmedKey, insertedIds);
  }

  await db
    .update(schema.profile)
    .set({
      lastCollectedAt: now,
      updatedAt: now,
    })
    .where(eq(schema.profile.id, DEFAULT_PROFILE_ID));

  return {
    fetchedCandidates: rawCandidates.length,
    selectedCount: enriched.length,
    insertedCount,
    usedGemini,
    lastCollectedAt: now,
  };
}
