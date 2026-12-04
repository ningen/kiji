import { defineHandler } from "void";
import { db, eq } from "void/db";
import { env } from "void/env";
import { z } from "zod";
import * as schema from "../../db/schema";
import {
  DEFAULT_PROFILE_ID,
  getProfileRow,
  getSourcesList,
} from "../../src/server/bootstrap";

const updateProfileSchema = z.object({
  interestText: z.string().trim().min(1).max(3000),
});

export const GET = defineHandler(async () => {
  const [profileRow, sources] = await Promise.all([
    getProfileRow(),
    getSourcesList(),
  ]);

  return {
    profile: {
      interestText: profileRow.interestText,
      swipesSinceUpdate: profileRow.swipesSinceUpdate,
      lastCollectedAt: profileRow.lastCollectedAt ?? null,
      lastProfileUpdatedAt: profileRow.lastProfileUpdatedAt ?? null,
      updatedAt: profileRow.updatedAt,
      geminiConfigured: Boolean(env.GEMINI_API_KEY?.trim()),
    },
    sources,
  };
});

export const PUT = defineHandler(async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid profile text" }, 400);
  }

  await getProfileRow();
  const now = new Date().toISOString();

  await db
    .update(schema.profile)
    .set({
      interestText: parsed.data.interestText,
      updatedAt: now,
    })
    .where(eq(schema.profile.id, DEFAULT_PROFILE_ID));

  const updated = await getProfileRow();
  return {
    profile: {
      interestText: updated.interestText,
      swipesSinceUpdate: updated.swipesSinceUpdate,
      lastCollectedAt: updated.lastCollectedAt ?? null,
      lastProfileUpdatedAt: updated.lastProfileUpdatedAt ?? null,
      updatedAt: updated.updatedAt,
      geminiConfigured: Boolean(env.GEMINI_API_KEY?.trim()),
    },
  };
});
