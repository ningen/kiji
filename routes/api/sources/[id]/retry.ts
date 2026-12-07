import { defineHandler } from "void";
import { db, eq } from "void/db";
import { env } from "void/env";
import * as schema from "../../../../db/schema";
import { runSingleSourceFetch } from "../../../../src/features/collection/pipeline";
import {
  ensureSeeded,
  getSourcesList,
  mapSourceRowToDto,
} from "../../../../src/server/bootstrap";

export const POST = defineHandler(async (c) => {
  await ensureSeeded();
  const id = c.req.param("id");
  if (!id) {
    return c.json({ error: "Missing source id" }, 400);
  }

  const rows = await db
    .select()
    .from(schema.sources)
    .where(eq(schema.sources.id, id))
    .limit(1);

  if (!rows[0]) {
    return c.json({ error: "Source not found" }, 404);
  }

  const source = mapSourceRowToDto(rows[0]);
  if (!source.feedUrl) {
    return c.json({ error: "このソースは単体再取得に対応していません" }, 400);
  }

  const result = await runSingleSourceFetch({
    source,
    geminiApiKey: env.GEMINI_API_KEY,
  });

  const sources = await getSourcesList();
  const updated = sources.find((s) => s.id === id) ?? source;

  return {
    source: updated,
    sources,
    insertedCount: result.insertedCount,
    error: result.error,
  };
});
