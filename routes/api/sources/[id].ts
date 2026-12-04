import { defineHandler } from "void";
import { db, eq } from "void/db";
import { z } from "zod";
import * as schema from "../../../db/schema";
import { ensureSeeded, getSourcesList } from "../../../src/server/bootstrap";

const toggleSchema = z.object({
  enabled: z.boolean(),
});

export const PATCH = defineHandler(async (c) => {
  await ensureSeeded();
  const id = c.req.param("id");
  if (!id) {
    return c.json({ error: "Missing source id" }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = toggleSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid request body" }, 400);
  }

  const existing = await db
    .select()
    .from(schema.sources)
    .where(eq(schema.sources.id, id))
    .limit(1);

  if (!existing[0]) {
    return c.json({ error: "Source not found" }, 404);
  }

  await db
    .update(schema.sources)
    .set({ enabled: parsed.data.enabled ? 1 : 0 })
    .where(eq(schema.sources.id, id));

  const sources = await getSourcesList();
  return { sources };
});
