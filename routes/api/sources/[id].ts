import { defineHandler } from "void";
import { db, eq } from "void/db";
import { z } from "zod";
import * as schema from "../../../db/schema";
import { ensureSeeded, getSourcesList } from "../../../src/server/bootstrap";

const patchSourceSchema = z.object({
  enabled: z.boolean().optional(),
  name: z.string().trim().min(1).max(100).optional(),
  deliveryMode: z.enum(["always", "curated"]).optional(),
  languageHint: z.enum(["ja", "en", "auto"]).optional(),
});

export const PATCH = defineHandler(async (c) => {
  await ensureSeeded();
  const id = c.req.param("id");
  if (!id) {
    return c.json({ error: "Missing source id" }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = patchSourceSchema.safeParse(body);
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

  const updates: Partial<typeof schema.sources.$inferInsert> = {};
  if (typeof parsed.data.enabled === "boolean") {
    updates.enabled = parsed.data.enabled ? 1 : 0;
  }
  if (typeof parsed.data.name === "string") {
    updates.name = parsed.data.name;
  }
  if (parsed.data.deliveryMode) {
    updates.deliveryMode = parsed.data.deliveryMode;
  }
  if (parsed.data.languageHint) {
    updates.languageHint = parsed.data.languageHint;
  }

  if (Object.keys(updates).length > 0) {
    await db
      .update(schema.sources)
      .set(updates)
      .where(eq(schema.sources.id, id));
  }

  const sources = await getSourcesList();
  return { sources };
});

export const DELETE = defineHandler(async (c) => {
  await ensureSeeded();
  const id = c.req.param("id");
  if (!id) {
    return c.json({ error: "Missing source id" }, 400);
  }

  const existing = await db
    .select()
    .from(schema.sources)
    .where(eq(schema.sources.id, id))
    .limit(1);

  if (!existing[0]) {
    return c.json({ error: "Source not found" }, 404);
  }

  if (existing[0].isCustom !== 1) {
    return c.json({ error: "プリセットソースは削除できません" }, 400);
  }

  await db.delete(schema.sources).where(eq(schema.sources.id, id));
  const sources = await getSourcesList();
  return { sources };
});
