import { defineHandler } from "void";
import { db, desc, eq } from "void/db";
import { env } from "void/env";
import * as schema from "../../db/schema";
import { backfillJapaneseArticles } from "../../src/features/collection/backfill";
import {
  ensureSeeded,
  getProfileRow,
  getSourcesList,
  mapArticleRowToDto,
} from "../../src/server/bootstrap";
import type { SavedResponseDto } from "../../src/shared/types";

export const GET = defineHandler(async (): Promise<SavedResponseDto> => {
  await ensureSeeded();

  const [profileRow, sourceList, rows] = await Promise.all([
    getProfileRow(),
    getSourcesList(),
    db
      .select()
      .from(schema.articles)
      .where(eq(schema.articles.status, "saved"))
      .orderBy(desc(schema.articles.decidedAt), desc(schema.articles.collectedAt))
      .limit(100),
  ]);

  const sourceMap = new Map(sourceList.map((s) => [s.id, s]));

  const { rows: localizedRows } = await backfillJapaneseArticles({
    rows,
    apiKey: env.GEMINI_API_KEY,
    interestProfile: profileRow.interestText,
    maxCount: 15,
  });

  return {
    items: localizedRows.map((row) => {
      const src = sourceMap.get(row.sourceId);
      return mapArticleRowToDto(
        row,
        src
          ? { isCustom: src.isCustom, deliveryMode: src.deliveryMode }
          : undefined,
      );
    }),
  };
});
