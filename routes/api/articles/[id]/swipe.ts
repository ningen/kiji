import { defineHandler } from "void";
import { db, eq } from "void/db";
import { env } from "void/env";
import { z } from "zod";
import * as schema from "../../../../db/schema";
import { applySwipeLearning } from "../../../../src/features/personalization/scoring";
import {
  getSourcesList,
  mapArticleRowToDto,
} from "../../../../src/server/bootstrap";

const swipeBodySchema = z.object({
  action: z.enum(["save", "skip", "undo", "unsave", "mark_read", "mark_unread"]),
});

export const POST = defineHandler(async (c) => {
  const id = c.req.param("id");
  if (!id) {
    return c.json({ error: "Missing article id" }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = swipeBodySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid swipe action" }, 400);
  }

  const rows = await db
    .select()
    .from(schema.articles)
    .where(eq(schema.articles.id, id))
    .limit(1);

  const article = rows[0];
  if (!article) {
    return c.json({ error: "Article not found" }, 404);
  }

  const now = new Date().toISOString();
  const action = parsed.data.action;

  const sources = await getSourcesList();
  const sourceMeta = sources.find((s) => s.id === article.sourceId);
  const meta = sourceMeta
    ? { isCustom: sourceMeta.isCustom, deliveryMode: sourceMeta.deliveryMode }
    : undefined;

  if (action === "undo" || action === "unsave") {
    await db
      .update(schema.articles)
      .set({
        status: action === "unsave" ? "skipped" : "unread",
        isRead: 0,
        decidedAt: action === "unsave" ? now : null,
      })
      .where(eq(schema.articles.id, id));

    const updated = await db
      .select()
      .from(schema.articles)
      .where(eq(schema.articles.id, id))
      .limit(1);

    return {
      article: mapArticleRowToDto(updated[0]!, meta),
      profileAutoUpdated: false,
    };
  }

  if (action === "mark_read" || action === "mark_unread") {
    await db
      .update(schema.articles)
      .set({
        isRead: action === "mark_read" ? 1 : 0,
      })
      .where(eq(schema.articles.id, id));

    const updated = await db
      .select()
      .from(schema.articles)
      .where(eq(schema.articles.id, id))
      .limit(1);

    return {
      article: mapArticleRowToDto(updated[0]!, meta),
      profileAutoUpdated: false,
    };
  }

  const nextStatus = action === "save" ? "saved" : "skipped";
  await db
    .update(schema.articles)
    .set({
      status: nextStatus,
      decidedAt: now,
    })
    .where(eq(schema.articles.id, id));

  const { profileAutoUpdated } = await applySwipeLearning({
    article,
    action,
    geminiApiKey: env.GEMINI_API_KEY,
  });

  const updated = await db
    .select()
    .from(schema.articles)
    .where(eq(schema.articles.id, id))
    .limit(1);

  return {
    article: mapArticleRowToDto(updated[0]!, meta),
    profileAutoUpdated,
  };
});
