import { asc, db, desc, eq } from "void/db";
import * as schema from "../../db/schema";
import {
  DEFAULT_SOURCES,
  INITIAL_INTEREST_PROFILE,
  SOURCE_MAP,
} from "../features/collection/sources";
import {
  compileInterestPrompt,
  DEFAULT_INTEREST_PREFERENCES,
  parseOrMigratePreferences,
} from "../features/personalization/preferences";
import type {
  ArticleCardDto,
  ArticleLanguage,
  ArticleStatus,
  ContentStatus,
  InterestPreferences,
  ProfileDto,
  SourceDeliveryMode,
  SourceDto,
  SourceKind,
  SourceLanguageHint,
  TagWeightDto,
} from "../shared/types";

export const DEFAULT_PROFILE_ID = "default";

export async function ensureSeeded(): Promise<void> {
  const now = new Date().toISOString();

  await db
    .insert(schema.profile)
    .values({
      id: DEFAULT_PROFILE_ID,
      interestText: INITIAL_INTEREST_PROFILE,
      preferencesJson: JSON.stringify(DEFAULT_INTEREST_PREFERENCES),
      learningSummary: null,
      swipesSinceUpdate: 0,
      lastCollectedAt: null,
      lastProfileUpdatedAt: null,
      updatedAt: now,
    })
    .onConflictDoNothing();

  for (const src of DEFAULT_SOURCES) {
    await db
      .insert(schema.sources)
      .values({
        id: src.id,
        name: src.name,
        kind: src.kind,
        enabled: src.defaultEnabled ? 1 : 0,
        weight: 0,
        sortOrder: src.sortOrder,
        isCustom: 0,
        feedUrl: src.feeds?.[0]?.url ?? null,
        siteUrl: null,
        iconUrl: null,
        deliveryMode: "curated",
        languageHint: src.languageHint,
        lastFetchedAt: null,
        lastError: null,
        etag: null,
      })
      .onConflictDoNothing();
  }
}

export async function getProfileRow() {
  await ensureSeeded();
  const rows = await db
    .select()
    .from(schema.profile)
    .where(eq(schema.profile.id, DEFAULT_PROFILE_ID))
    .limit(1);
  return rows[0]!;
}

export function resolveProfilePreferences(
  profileRow: typeof schema.profile.$inferSelect,
): InterestPreferences {
  return parseOrMigratePreferences(
    profileRow.preferencesJson,
    profileRow.interestText,
  );
}

export function mapProfileRowToDto(
  row: typeof schema.profile.$inferSelect,
  geminiConfigured: boolean,
): ProfileDto {
  const preferences = resolveProfilePreferences(row);
  return {
    interestText: row.interestText || compileInterestPrompt(preferences),
    preferences,
    learningSummary: row.learningSummary ?? null,
    swipesSinceUpdate: row.swipesSinceUpdate,
    lastCollectedAt: row.lastCollectedAt ?? null,
    lastProfileUpdatedAt: row.lastProfileUpdatedAt ?? null,
    updatedAt: row.updatedAt,
    geminiConfigured,
  };
}

export function mapSourceRowToDto(
  row: typeof schema.sources.$inferSelect,
): SourceDto {
  const preset = SOURCE_MAP.get(row.id);
  return {
    id: row.id,
    name: row.name,
    kind: row.kind as SourceKind,
    enabled: row.enabled === 1,
    weight: row.weight,
    sortOrder: row.sortOrder,
    isCustom: row.isCustom === 1,
    feedUrl: row.feedUrl ?? null,
    siteUrl: row.siteUrl ?? null,
    iconUrl: row.iconUrl ?? null,
    deliveryMode: (row.deliveryMode === "always"
      ? "always"
      : "curated") as SourceDeliveryMode,
    languageHint: (row.languageHint === "ja" || row.languageHint === "en"
      ? row.languageHint
      : "auto") as SourceLanguageHint,
    lastFetchedAt: row.lastFetchedAt ?? null,
    lastError: row.lastError ?? null,
    subtitle: preset?.subtitle,
  };
}

export async function getSourcesList(): Promise<SourceDto[]> {
  await ensureSeeded();
  const rows = await db
    .select()
    .from(schema.sources)
    .orderBy(asc(schema.sources.sortOrder), asc(schema.sources.id));
  return rows.map(mapSourceRowToDto);
}

export async function getTagWeightsList(
  pinnedTags: string[] = [],
): Promise<TagWeightDto[]> {
  const pinnedSet = new Set(pinnedTags.map((t) => t.toLowerCase()));
  const rows = await db
    .select()
    .from(schema.tagWeights)
    .orderBy(desc(schema.tagWeights.weight));

  return rows.map((row) => ({
    tag: row.tag,
    weight: row.weight,
    updatedAt: row.updatedAt,
    pinned: pinnedSet.has(row.tag.toLowerCase()),
  }));
}

export function parseTagsJson(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((v): v is string => typeof v === "string")
        .slice(0, 3);
    }
  } catch {
    // ignore malformed json
  }
  return [];
}

export function estimateReadMinutes(row: {
  contentText?: string | null;
  rssContentHtml?: string | null;
  translatedHtml?: string | null;
  summaryJa?: string | null;
  language?: string;
}): number {
  const textSource =
    row.contentText ||
    row.translatedHtml?.replace(/<[^>]+>/g, " ") ||
    row.rssContentHtml?.replace(/<[^>]+>/g, " ") ||
    "";
  const cleaned = textSource.replace(/\s+/g, " ").trim();
  if (cleaned.length >= 200) {
    const isJa =
      row.language === "ja" ||
      /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/.test(cleaned.slice(0, 120));
    const minutes = isJa
      ? Math.round(cleaned.length / 550)
      : Math.round(cleaned.split(/\s+/).length / 220);
    return Math.max(2, Math.min(20, minutes));
  }
  return 4;
}

export function mapArticleRowToDto(
  row: typeof schema.articles.$inferSelect,
  sourceMeta?: { isCustom: boolean; deliveryMode: SourceDeliveryMode },
): ArticleCardDto {
  const hasDeepNote = Boolean(row.deepCoreJa && row.deepTakeawayJa);
  return {
    id: row.id,
    url: row.url,
    sourceId: row.sourceId,
    sourceName: row.sourceName,
    originalTitle: row.originalTitle,
    titleJa: row.titleJa,
    summaryJa: row.summaryJa,
    whyJa: row.whyJa,
    tags: parseTagsJson(row.tagsJson),
    language: (row.language === "ja" ? "ja" : "en") as ArticleLanguage,
    publishedAt: row.publishedAt,
    collectedAt: row.collectedAt,
    score: row.score,
    status: row.status as ArticleStatus,
    isRead: row.isRead === 1,
    decidedAt: row.decidedAt ?? null,
    contentStatus: row.contentStatus as ContentStatus,
    hasDeepNote,
    deepNote: hasDeepNote
      ? {
          core: row.deepCoreJa!,
          takeaway: row.deepTakeawayJa!,
        }
      : null,
    isCustomSource: sourceMeta?.isCustom ?? row.sourceId.startsWith("custom_"),
    deliveryMode: sourceMeta?.deliveryMode ?? "curated",
    estimatedReadMinutes: estimateReadMinutes(row),
    hasTranslatedHtml: Boolean(row.translatedHtml),
  };
}
