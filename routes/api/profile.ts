import { defineHandler } from "void";
import { db, eq } from "void/db";
import { env } from "void/env";
import { z } from "zod";
import * as schema from "../../db/schema";
import {
  compileInterestPrompt,
  interestPreferencesSchema,
  normalizePreferencesInput,
} from "../../src/features/personalization/preferences";
import {
  DEFAULT_PROFILE_ID,
  getProfileRow,
  getSourcesList,
  getTagWeightsList,
  mapProfileRowToDto,
  resolveProfilePreferences,
} from "../../src/server/bootstrap";

const updateProfileSchema = z.union([
  z.object({
    preferences: interestPreferencesSchema,
  }),
  z.object({
    interestText: z.string().trim().min(1).max(3000),
  }),
]);

export const GET = defineHandler(async () => {
  const [profileRow, sources] = await Promise.all([
    getProfileRow(),
    getSourcesList(),
  ]);

  const geminiConfigured = Boolean(env.GEMINI_API_KEY?.trim());
  const profile = mapProfileRowToDto(profileRow, geminiConfigured);
  const tagWeights = await getTagWeightsList(profile.preferences.pinnedTags);

  return {
    profile,
    sources,
    tagWeights,
  };
});

export const PUT = defineHandler(async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid profile payload" }, 400);
  }

  await getProfileRow();
  const now = new Date().toISOString();
  const geminiConfigured = Boolean(env.GEMINI_API_KEY?.trim());

  if ("preferences" in parsed.data) {
    const normalized = normalizePreferencesInput(parsed.data.preferences);
    const compiled = compileInterestPrompt(normalized);
    await db
      .update(schema.profile)
      .set({
        preferencesJson: JSON.stringify(normalized),
        interestText: compiled,
        updatedAt: now,
      })
      .where(eq(schema.profile.id, DEFAULT_PROFILE_ID));
  } else {
    await db
      .update(schema.profile)
      .set({
        interestText: parsed.data.interestText,
        updatedAt: now,
      })
      .where(eq(schema.profile.id, DEFAULT_PROFILE_ID));
  }

  const updated = await getProfileRow();
  const prefs = resolveProfilePreferences(updated);
  const tagWeights = await getTagWeightsList(prefs.pinnedTags);

  return {
    profile: mapProfileRowToDto(updated, geminiConfigured),
    tagWeights,
  };
});
