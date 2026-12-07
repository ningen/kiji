import { defineHandler } from "void";
import { db, eq } from "void/db";
import { z } from "zod";
import * as schema from "../../../../db/schema";
import { applyArticleTopicFeedback } from "../../../../src/features/personalization/scoring";
import {
  getProfileRow,
  getTagWeightsList,
  resolveProfilePreferences,
} from "../../../../src/server/bootstrap";

const feedbackSchema = z.object({
  sentiment: z.enum(["more", "less"]),
  revert: z.boolean().optional(),
});

export const POST = defineHandler(async (c) => {
  const id = c.req.param("id");
  if (!id) {
    return c.json({ error: "Missing article id" }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = feedbackSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid feedback payload" }, 400);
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

  const result = await applyArticleTopicFeedback({
    article,
    sentiment: parsed.data.sentiment,
    revert: parsed.data.revert,
  });

  const profileRow = await getProfileRow();
  const prefs = resolveProfilePreferences(profileRow);
  const tagWeights = await getTagWeightsList(prefs.pinnedTags);

  return {
    ok: true,
    tags: result.tags,
    delta: result.delta,
    tagWeights,
  };
});
