import { db, desc, eq } from "void/db";
import * as schema from "../../../db/schema";
import { evolveInterestProfile } from "../llm/gemini";
import { DEFAULT_PROFILE_ID, parseTagsJson } from "../../server/bootstrap";

export const PROFILE_EVOLVE_SWIPE_THRESHOLD = 15;
const TAG_SAVE_DELTA = 1.0;
const TAG_SKIP_DELTA = -0.6;
const SOURCE_SAVE_DELTA = 0.5;
const SOURCE_SKIP_DELTA = -0.3;
const WEIGHT_MIN = -10;
const WEIGHT_MAX = 15;

export function clampWeight(value: number): number {
  return Math.max(WEIGHT_MIN, Math.min(WEIGHT_MAX, Number(value.toFixed(2))));
}

/**
 * Pure scoring helper combining LLM relevance (0..100) with learned tag and source weights.
 */
export function computePersonalizedScore(params: {
  baseRelevance: number;
  tags: string[];
  tagWeights: Record<string, number>;
  sourceWeight: number;
}): number {
  const tagBonus = params.tags.reduce(
    (sum, tag) => sum + (params.tagWeights[tag] ?? 0) * 2.5,
    0,
  );
  const sourceBonus = params.sourceWeight * 3.0;
  return Number((params.baseRelevance + tagBonus + sourceBonus).toFixed(2));
}

export async function applySwipeLearning(params: {
  article: typeof schema.articles.$inferSelect;
  action: "save" | "skip";
  geminiApiKey?: string;
}): Promise<{ profileAutoUpdated: boolean }> {
  const now = new Date().toISOString();
  const isSave = params.action === "save";
  const tagDelta = isSave ? TAG_SAVE_DELTA : TAG_SKIP_DELTA;
  const sourceDelta = isSave ? SOURCE_SAVE_DELTA : SOURCE_SKIP_DELTA;

  // 1. Update source weight
  const srcRows = await db
    .select()
    .from(schema.sources)
    .where(eq(schema.sources.id, params.article.sourceId))
    .limit(1);

  if (srcRows[0]) {
    await db
      .update(schema.sources)
      .set({ weight: clampWeight(srcRows[0].weight + sourceDelta) })
      .where(eq(schema.sources.id, params.article.sourceId));
  }

  // 2. Update tag weights
  const tags = parseTagsJson(params.article.tagsJson);
  for (const tag of tags) {
    const existing = await db
      .select()
      .from(schema.tagWeights)
      .where(eq(schema.tagWeights.tag, tag))
      .limit(1);
    if (existing[0]) {
      await db
        .update(schema.tagWeights)
        .set({
          weight: clampWeight(existing[0].weight + tagDelta),
          updatedAt: now,
        })
        .where(eq(schema.tagWeights.tag, tag));
    } else {
      await db.insert(schema.tagWeights).values({
        tag,
        weight: clampWeight(tagDelta),
        updatedAt: now,
      });
    }
  }

  // 3. Record swipe event
  await db.insert(schema.swipeEvents).values({
    id: crypto.randomUUID(),
    articleId: params.article.id,
    action: params.action,
    createdAt: now,
  });

  // 4. Increment counter and check if we should auto-evolve interest profile with gemini-2.5-pro
  const profRows = await db
    .select()
    .from(schema.profile)
    .where(eq(schema.profile.id, DEFAULT_PROFILE_ID))
    .limit(1);
  const currentProfile = profRows[0];
  if (!currentProfile) return { profileAutoUpdated: false };

  const nextCount = currentProfile.swipesSinceUpdate + 1;

  if (
    nextCount >= PROFILE_EVOLVE_SWIPE_THRESHOLD &&
    params.geminiApiKey?.trim()
  ) {
    try {
      const recentEvents = await db
        .select()
        .from(schema.swipeEvents)
        .orderBy(desc(schema.swipeEvents.createdAt))
        .limit(30);

      const recentArticleIds = new Set(recentEvents.map((e) => e.articleId));
      const allArticles = await db
        .select()
        .from(schema.articles)
        .orderBy(desc(schema.articles.decidedAt))
        .limit(60);

      const byId = new Map(
        allArticles
          .filter((a) => recentArticleIds.has(a.id))
          .map((a) => [a.id, a]),
      );

      const savedExamples: Array<{
        title: string;
        source: string;
        tags: string[];
      }> = [];
      const skippedExamples: Array<{
        title: string;
        source: string;
        tags: string[];
      }> = [];

      for (const ev of recentEvents) {
        const art = byId.get(ev.articleId);
        if (!art) continue;
        const entry = {
          title: art.titleJa || art.originalTitle,
          source: art.sourceName,
          tags: parseTagsJson(art.tagsJson),
        };
        if (ev.action === "save" && savedExamples.length < 10) {
          savedExamples.push(entry);
        } else if (ev.action === "skip" && skippedExamples.length < 10) {
          skippedExamples.push(entry);
        }
      }

      const evolved = await evolveInterestProfile({
        apiKey: params.geminiApiKey,
        currentProfile: currentProfile.interestText,
        savedExamples,
        skippedExamples,
      });

      if (evolved) {
        await db
          .update(schema.profile)
          .set({
            interestText: evolved,
            swipesSinceUpdate: 0,
            lastProfileUpdatedAt: now,
            updatedAt: now,
          })
          .where(eq(schema.profile.id, DEFAULT_PROFILE_ID));
        return { profileAutoUpdated: true };
      }
    } catch {
      // Keep swipe responsive even if background profile evolution fails
    }
  }

  await db
    .update(schema.profile)
    .set({
      swipesSinceUpdate: nextCount,
      updatedAt: now,
    })
    .where(eq(schema.profile.id, DEFAULT_PROFILE_ID));

  return { profileAutoUpdated: false };
}
