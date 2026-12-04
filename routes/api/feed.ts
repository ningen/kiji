import { defineHandler } from "void";
import { db, desc, eq } from "void/db";
import * as schema from "../../db/schema";
import {
  ensureSeeded,
  getProfileRow,
  mapArticleRowToDto,
} from "../../src/server/bootstrap";
import { formatHeaderDate, getJstParts } from "../../src/shared/time";
import type { FeedResponseDto } from "../../src/shared/types";

export const GET = defineHandler(async (): Promise<FeedResponseDto> => {
  await ensureSeeded();

  const [profileRow, unreadRows, decidedRows] = await Promise.all([
    getProfileRow(),
    db
      .select()
      .from(schema.articles)
      .where(eq(schema.articles.status, "unread"))
      .orderBy(desc(schema.articles.score), desc(schema.articles.collectedAt))
      .limit(30),
    db
      .select({ decidedAt: schema.articles.decidedAt })
      .from(schema.articles)
      .orderBy(desc(schema.articles.decidedAt))
      .limit(80),
  ]);

  const today = getJstParts();
  const completedToday = decidedRows.filter((row) => {
    if (!row.decidedAt) return false;
    const parts = getJstParts(new Date(row.decidedAt));
    return (
      parts.year === today.year &&
      parts.month === today.month &&
      parts.day === today.day
    );
  }).length;

  const cards = unreadRows.map(mapArticleRowToDto);

  return {
    dateLabel: formatHeaderDate(),
    totalCount: cards.length + completedToday,
    completedCount: completedToday,
    cards,
    lastCollectedAt: profileRow.lastCollectedAt ?? null,
  };
});
