import { db, asc, eq } from "void/db";
import * as schema from "../../db/schema";
import {
  DEFAULT_SOURCES,
  INITIAL_INTEREST_PROFILE,
} from "../features/collection/sources";
import type {
  ArticleCardDto,
  ArticleLanguage,
  ArticleStatus,
  ContentStatus,
  SourceDto,
  SourceKind,
} from "../shared/types";

export const DEFAULT_PROFILE_ID = "default";

export async function ensureSeeded(): Promise<void> {
  const now = new Date().toISOString();

  await db
    .insert(schema.profile)
    .values({
      id: DEFAULT_PROFILE_ID,
      interestText: INITIAL_INTEREST_PROFILE,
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

export async function getSourcesList(): Promise<SourceDto[]> {
  await ensureSeeded();
  const rows = await db
    .select()
    .from(schema.sources)
    .orderBy(asc(schema.sources.sortOrder));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    kind: row.kind as SourceKind,
    enabled: row.enabled === 1,
    weight: row.weight,
    sortOrder: row.sortOrder,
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

export function mapArticleRowToDto(
  row: typeof schema.articles.$inferSelect,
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
    decidedAt: row.decidedAt ?? null,
    contentStatus: row.contentStatus as ContentStatus,
    hasDeepNote,
    deepNote: hasDeepNote
      ? {
          core: row.deepCoreJa!,
          takeaway: row.deepTakeawayJa!,
        }
      : null,
  };
}
