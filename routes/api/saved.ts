import { defineHandler } from "void";
import { db, desc, eq } from "void/db";
import * as schema from "../../db/schema";
import { ensureSeeded, mapArticleRowToDto } from "../../src/server/bootstrap";
import type { SavedResponseDto } from "../../src/shared/types";

export const GET = defineHandler(async (): Promise<SavedResponseDto> => {
  await ensureSeeded();

  const rows = await db
    .select()
    .from(schema.articles)
    .where(eq(schema.articles.status, "saved"))
    .orderBy(desc(schema.articles.decidedAt), desc(schema.articles.collectedAt))
    .limit(100);

  return {
    items: rows.map(mapArticleRowToDto),
  };
});
