import { db, desc, eq, inArray } from "void/db";
import * as schema from "../../../db/schema";
import type { CollectResultDto, SourceDto } from "../../shared/types";
import {
  DEFAULT_PROFILE_ID,
  ensureSeeded,
  getProfileRow,
  getSourcesList,
  resolveProfilePreferences,
} from "../../server/bootstrap";
import {
  filterAndTagCandidates,
  summarizeSelectedArticles,
} from "../llm/gemini";
import { compileInterestPrompt } from "../personalization/preferences";
import { computePersonalizedScore } from "../personalization/scoring";
import { backfillJapaneseArticles } from "./backfill";
import {
  fetchAllEnabledCandidatesWithOutcomes,
  fetchCustomRssSource,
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
  if (sourceId.startsWith("custom_")) {
    return ["購読ブログ"];
  }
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

/**
 * Pure helper separating `deliveryMode === 'always'` personal blog items
 * (which must bypass Tier 1 AI filtering) from curated candidates.
 */
export function partitionCandidatesByDeliveryMode(
  candidates: RawCandidateArticle[],
): {
  alwaysCandidates: RawCandidateArticle[];
  curatedCandidates: RawCandidateArticle[];
} {
  const alwaysCandidates: RawCandidateArticle[] = [];
  const curatedCandidates: RawCandidateArticle[] = [];
  for (const c of candidates) {
    if (c.deliveryMode === "always") {
      alwaysCandidates.push(c);
    } else {
      curatedCandidates.push(c);
    }
  }
  return { alwaysCandidates, curatedCandidates };
}

export async function runSingleSourceFetch(params: {
  source: SourceDto;
  geminiApiKey?: string;
  fetcher?: typeof fetch;
}): Promise<{ insertedCount: number; error: string | null; fetchedAt: string }> {
  const { items, outcome } = await fetchCustomRssSource(
    params.source,
    params.fetcher,
    12,
  );

  await db
    .update(schema.sources)
    .set({
      lastFetchedAt: outcome.fetchedAt,
      lastError: outcome.error,
    })
    .where(eq(schema.sources.id, params.source.id));

  if (!outcome.ok || items.length === 0) {
    return {
      insertedCount: 0,
      error: outcome.error,
      fetchedAt: outcome.fetchedAt,
    };
  }

  const existingUrlRows = await db
    .select({ url: schema.articles.url })
    .from(schema.articles);
  const existingUrls = new Set(existingUrlRows.map((r) => r.url));
  const fresh = items.filter((i) => !existingUrls.has(i.url)).slice(0, 6);

  if (fresh.length === 0) {
    return { insertedCount: 0, error: null, fetchedAt: outcome.fetchedAt };
  }

  const profileRow = await getProfileRow();
  const prefs = resolveProfilePreferences(profileRow);
  const compiledInterest = compileInterestPrompt(prefs);
  const trimmedKey = params.geminiApiKey?.trim() || "";
  const now = new Date().toISOString();

  let summaryMap = new Map<
    number,
    { titleJa: string; summaryJa: string; whyJa: string }
  >();
  if (trimmedKey) {
    try {
      const summarized = await summarizeSelectedArticles({
        apiKey: trimmedKey,
        interestProfile: compiledInterest,
        articles: fresh.map((c, idx) => ({
          idx,
          sourceName: c.sourceName,
          title: c.title,
          snippet: c.snippet,
          language: c.language,
        })),
        fetcher: params.fetcher,
      });
      summaryMap = new Map(summarized.map((s) => [s.idx, s]));
    } catch {
      // keep non-LLM fallback
    }
  }

  let insertedCount = 0;
  const insertedIds: string[] = [];
  for (let idx = 0; idx < fresh.length; idx++) {
    const candidate = fresh[idx]!;
    const sum = summaryMap.get(idx);
    const id = await hashUrl(candidate.url);
    try {
      await db
        .insert(schema.articles)
        .values({
          id,
          url: candidate.url,
          sourceId: candidate.sourceId,
          sourceName: candidate.sourceName,
          originalTitle: candidate.title,
          titleJa: sum?.titleJa?.trim() || candidate.title,
          summaryJa:
            sum?.summaryJa?.trim() ||
            candidate.snippet.slice(0, 180) ||
            candidate.title,
          whyJa:
            params.source.deliveryMode === "always"
              ? "購読中の個人ブログ（新着）"
              : sum?.whyJa?.trim() || `${candidate.sourceName} の新着記事`,
          tagsJson: JSON.stringify(fallbackTagsForSource(candidate.sourceId)),
          language: candidate.language,
          publishedAt: candidate.publishedAt,
          collectedAt: now,
          score: params.source.deliveryMode === "always" ? 120 : 75,
          status: "unread",
          isRead: 0,
          decidedAt: null,
          rssContentHtml: candidate.rssContentHtml,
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

  if (trimmedKey && insertedIds.length > 0) {
    await prefetchPendingEnglishArticles({
      apiKey: trimmedKey,
      priorityIds: insertedIds,
      maxArticles: 6,
      concurrency: 2,
      timeBudgetMs: 18_000,
      fetcher: params.fetcher,
    }).catch(() => undefined);
  }

  return { insertedCount, error: null, fetchedAt: outcome.fetchedAt };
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

  const sourceWeightMap = new Map(sourceList.map((s) => [s.id, s.weight]));
  const tagWeights: Record<string, number> = {};
  for (const row of tagWeightRows) {
    tagWeights[row.tag] = row.weight;
  }
  const existingUrls = new Set(existingUrlRows.map((r) => r.url));
  const preferences = resolveProfilePreferences(profileRow);
  const compiledInterestProfile = compileInterestPrompt(preferences, tagWeights);

  // 1. Fetch fresh candidates from all enabled sources (preset + custom RSS)
  const { candidates: rawCandidates, outcomes } =
    await fetchAllEnabledCandidatesWithOutcomes(sourceList, params.fetcher);

  // Persist fetch outcomes for custom sources (last_fetched_at / last_error)
  for (const outcome of outcomes) {
    await db
      .update(schema.sources)
      .set({
        lastFetchedAt: outcome.fetchedAt,
        lastError: outcome.error,
      })
      .where(eq(schema.sources.id, outcome.sourceId))
      .catch(() => undefined);
  }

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
        interestProfile: compiledInterestProfile,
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
    isAlways: boolean;
  }

  interface EnrichedArticle {
    candidate: RawCandidateArticle;
    titleJa: string;
    summaryJa: string;
    whyJa: string;
    tags: string[];
    score: number;
  }

  const { alwaysCandidates, curatedCandidates } =
    partitionCandidatesByDeliveryMode(freshCandidates);

  // `always` subscribed personal blogs bypass Tier 1 AI filtering completely
  const alwaysSelected: SelectedCandidate[] = alwaysCandidates
    .slice(0, 10)
    .map((candidate, idx) => ({
      idx: 10_000 + idx,
      candidate,
      tags: fallbackTagsForSource(candidate.sourceId),
      score: 120 + Math.max(0, 10 - idx),
      isAlways: true,
    }));

  const curatedLimit = Math.max(5, targetCount - Math.min(alwaysSelected.length, 5));
  let curatedSelected: SelectedCandidate[] = [];

  if (curatedCandidates.length > 0 && trimmedKey) {
    try {
      // Stage 1: Tier 1 (gemini-2.5-flash-lite) — filter & tag curated sources
      const filtered = await filterAndTagCandidates({
        apiKey: trimmedKey,
        interestProfile: compiledInterestProfile,
        tagWeights,
        candidates: curatedCandidates.map((c, idx) => ({
          idx,
          sourceName: c.sourceName,
          title: c.title,
          snippet: c.snippet,
          language: c.language,
        })),
        limit: curatedLimit,
        fetcher: params.fetcher,
      });

      curatedSelected = filtered
        .filter((f) => f.idx >= 0 && f.idx < curatedCandidates.length)
        .map((f) => {
          const candidate = curatedCandidates[f.idx]!;
          const personalizedScore = computePersonalizedScore({
            baseRelevance: f.relevance,
            tags: f.tags,
            tagWeights,
            sourceWeight: sourceWeightMap.get(candidate.sourceId) ?? 0,
            preferences,
            title: candidate.title,
            snippet: candidate.snippet,
          });
          return {
            idx: f.idx,
            candidate,
            tags:
              f.tags.length > 0
                ? f.tags
                : fallbackTagsForSource(candidate.sourceId),
            score: personalizedScore,
            isAlways: false,
          };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, curatedLimit);
    } catch {
      curatedSelected = [];
    }
  }

  if (curatedCandidates.length > 0 && curatedSelected.length === 0) {
    curatedSelected = curatedCandidates
      .slice(0, curatedLimit)
      .map((candidate, idx) => {
        const tags = fallbackTagsForSource(candidate.sourceId);
        const score = computePersonalizedScore({
          baseRelevance: Math.round(candidate.baseSignal * 70 + 20),
          tags,
          tagWeights,
          sourceWeight: sourceWeightMap.get(candidate.sourceId) ?? 0,
          preferences,
          title: candidate.title,
          snippet: candidate.snippet,
        });
        return { idx, candidate, tags, score, isAlways: false };
      });
  }

  const selectedCandidates: SelectedCandidate[] = [
    ...alwaysSelected,
    ...curatedSelected,
  ];

  let enriched: EnrichedArticle[] = [];

  if (trimmedKey && selectedCandidates.length > 0) {
    try {
      // Stage 2: Tier 2 (gemini-2.5-flash) — Japanese title, summary & 1-line why
      const summarized = await summarizeSelectedArticles({
        apiKey: trimmedKey,
        interestProfile: compiledInterestProfile,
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
          whyJa: item.isAlways
            ? "購読中の個人ブログ（新着）"
            : sum?.whyJa?.trim() || `${item.candidate.sourceName} の注目記事`,
          tags: item.tags,
          score: item.score,
        };
      });

      usedGemini = true;
    } catch {
      enriched = [];
    }
  }

  if (enriched.length === 0) {
    enriched = selectedCandidates.map((item) => ({
      candidate: item.candidate,
      titleJa: item.candidate.title,
      summaryJa:
        item.candidate.snippet.slice(0, 180) || item.candidate.title,
      whyJa: item.isAlways
        ? "購読中の個人ブログ（新着）"
        : `${item.candidate.sourceName} の新着ピックアップ`,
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
          isRead: 0,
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
    const existingActive = await db
      .select()
      .from(schema.articles)
      .where(inArray(schema.articles.status, ["unread", "saved"]))
      .orderBy(desc(schema.articles.collectedAt))
      .limit(40);
    await backfillJapaneseArticles({
      rows: existingActive,
      apiKey: trimmedKey,
      interestProfile: compiledInterestProfile,
      fetcher: params.fetcher,
      maxCount: 20,
    });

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
