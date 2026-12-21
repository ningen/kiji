import { and, asc, db, eq, inArray } from "void/db";
import * as schema from "../../../db/schema";
import { parseTagsJson } from "../../server/bootstrap";
import { formatJstDateKey } from "../../shared/time";
import {
  DIAGRAM_TYPES,
  type DigestDiagram,
  type DigestDto,
  type DigestItemDto,
  type DigestMap,
  type DigestResponseDto,
} from "../../shared/digest";
import {
  DEFAULT_NONE_REASON,
  MAX_QUOTE_CHARS,
  buildFallbackDigestMap,
  sanitizeDigestMap,
} from "./figure";

function parseStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === "string");
    }
  } catch {
    // ignore malformed json
  }
  return [];
}

function parseStoredDiagram(
  raw: string,
  fallback: { summaryJa: string; titleJa: string },
): DigestDiagram {
  try {
    const parsed = JSON.parse(raw) as { type?: unknown };
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.type === "string" &&
      (DIAGRAM_TYPES as readonly string[]).includes(parsed.type)
    ) {
      return parsed as DigestDiagram;
    }
  } catch {
    // ignore malformed json
  }
  const quote = fallback.summaryJa.slice(0, MAX_QUOTE_CHARS) || fallback.titleJa;
  return {
    type: "none",
    reason: DEFAULT_NONE_REASON,
    quote,
    points: [fallback.titleJa],
  };
}

function parseStoredMap(
  raw: string,
  items: Array<{ articleId: string; titleJa: string; summaryJa: string }>,
): DigestMap {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return sanitizeDigestMap(
      parsed,
      items.map((item) => ({
        id: item.articleId,
        title: item.titleJa,
        summary: item.summaryJa,
      })),
    );
  } catch {
    return buildFallbackDigestMap(
      items.map((item) => ({
        id: item.articleId,
        title: item.titleJa,
        summary: item.summaryJa,
      })),
    );
  }
}

export async function getDigestDtoByDate(
  dateKey: string,
): Promise<DigestDto | null> {
  const digestRows = await db
    .select()
    .from(schema.digests)
    .where(eq(schema.digests.dateKey, dateKey))
    .limit(1);
  const digest = digestRows[0];
  if (!digest) return null;

  const itemRows = await db
    .select()
    .from(schema.digestItems)
    .where(eq(schema.digestItems.digestId, digest.id))
    .orderBy(asc(schema.digestItems.position));

  const articleIds = itemRows.map((row) => row.articleId);
  const readMap = new Map<string, boolean>();
  if (articleIds.length > 0) {
    const articleRows = await db
      .select({
        id: schema.articles.id,
        isRead: schema.articles.isRead,
      })
      .from(schema.articles)
      .where(inArray(schema.articles.id, articleIds));
    for (const row of articleRows) {
      readMap.set(row.id, row.isRead === 1);
    }
  }

  const items: DigestItemDto[] = itemRows.map((row) => ({
    articleId: row.articleId,
    position: row.position,
    titleJa: row.titleJa,
    sourceName: row.sourceName,
    url: row.url,
    summaryJa: row.summaryJa,
    tags: parseTagsJson(row.tagsJson).slice(0, 3),
    publishedAt: row.publishedAt ?? null,
    articleTypeLabel: row.articleTypeLabel,
    conclusion: row.conclusion,
    summaryLines: parseStringArray(row.summaryLinesJson).slice(0, 3),
    diagram: parseStoredDiagram(row.diagramJson, {
      summaryJa: row.summaryJa,
      titleJa: row.titleJa,
    }),
    isRead: readMap.get(row.articleId) ?? row.isRead === 1,
  }));

  const map = parseStoredMap(
    digest.mapJson,
    items.map((item) => ({
      articleId: item.articleId,
      titleJa: item.titleJa,
      summaryJa: item.summaryJa,
    })),
  );

  return {
    id: digest.id,
    dateKey: digest.dateKey,
    title: digest.title,
    generatedBy:
      digest.generatedBy === "manual" ? "manual" : "cron",
    generatedAt: digest.generatedAt,
    updatedAt: digest.updatedAt,
    articleCount: items.length,
    checkedCount: items.filter((item) => item.isRead).length,
    map,
    items,
  };
}

export async function countSavedUnread(): Promise<number> {
  const rows = await db
    .select({ id: schema.articles.id })
    .from(schema.articles)
    .where(
      and(
        eq(schema.articles.status, "saved"),
        eq(schema.articles.isRead, 0),
      ),
    )
    .limit(200);
  return rows.length;
}

export async function getTodayDigestResponse(
  now: Date = new Date(),
): Promise<DigestResponseDto> {
  const todayKey = formatJstDateKey(now);
  const [digest, savedUnreadCount] = await Promise.all([
    getDigestDtoByDate(todayKey),
    countSavedUnread(),
  ]);
  return { digest, todayKey, savedUnreadCount };
}

export async function setDigestReadState(params: {
  articleIds: string[];
  read: boolean;
  dateKey?: string;
}): Promise<number> {
  const uniqueIds = Array.from(new Set(params.articleIds.filter(Boolean)));
  if (uniqueIds.length === 0) return 0;

  const nowIso = new Date().toISOString();
  await db
    .update(schema.articles)
    .set({ isRead: params.read ? 1 : 0 })
    .where(inArray(schema.articles.id, uniqueIds));

  const dateKey = params.dateKey ?? formatJstDateKey();
  const digestRows = await db
    .select({ id: schema.digests.id })
    .from(schema.digests)
    .where(eq(schema.digests.dateKey, dateKey))
    .limit(1);
  const digest = digestRows[0];
  if (digest) {
    await db
      .update(schema.digestItems)
      .set({
        isRead: params.read ? 1 : 0,
        checkedAt: params.read ? nowIso : null,
      })
      .where(
        and(
          eq(schema.digestItems.digestId, digest.id),
          inArray(schema.digestItems.articleId, uniqueIds),
        ),
      );
  }

  return uniqueIds.length;
}
