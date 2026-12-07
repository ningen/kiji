import { defineHandler } from "void";
import { db, eq } from "void/db";
import { env } from "void/env";
import { z } from "zod";
import * as schema from "../../../db/schema";
import {
  compileInterestPrompt,
  normalizePreferencesInput,
} from "../../../src/features/personalization/preferences";
import {
  DEFAULT_PROFILE_ID,
  getProfileRow,
  getTagWeightsList,
  mapProfileRowToDto,
  resolveProfilePreferences,
} from "../../../src/server/bootstrap";

const tagActionSchema = z.object({
  action: z.enum(["pin", "unpin", "reset", "mute", "reset_all"]),
  tag: z.string().trim().min(1).max(60).optional(),
});

export const PATCH = defineHandler(async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = tagActionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid tag action" }, 400);
  }

  const profileRow = await getProfileRow();
  const prefs = resolveProfilePreferences(profileRow);
  const now = new Date().toISOString();
  const { action, tag } = parsed.data;

  if (action === "reset_all") {
    await db.delete(schema.tagWeights);
    const nextPrefs = normalizePreferencesInput({
      ...prefs,
      pinnedTags: [],
    });
    const compiled = compileInterestPrompt(nextPrefs);
    await db
      .update(schema.profile)
      .set({
        preferencesJson: JSON.stringify(nextPrefs),
        interestText: compiled,
        learningSummary: null,
        swipesSinceUpdate: 0,
        updatedAt: now,
      })
      .where(eq(schema.profile.id, DEFAULT_PROFILE_ID));
  } else {
    if (!tag) {
      return c.json({ error: "Missing tag" }, 400);
    }

    if (action === "reset") {
      await db
        .delete(schema.tagWeights)
        .where(eq(schema.tagWeights.tag, tag));
      const nextPrefs = normalizePreferencesInput({
        ...prefs,
        pinnedTags: prefs.pinnedTags.filter(
          (t) => t.toLowerCase() !== tag.toLowerCase(),
        ),
      });
      await db
        .update(schema.profile)
        .set({
          preferencesJson: JSON.stringify(nextPrefs),
          interestText: compileInterestPrompt(nextPrefs),
          updatedAt: now,
        })
        .where(eq(schema.profile.id, DEFAULT_PROFILE_ID));
    } else if (action === "pin") {
      const nextPrefs = normalizePreferencesInput({
        ...prefs,
        pinnedTags: [...prefs.pinnedTags, tag],
      });
      await db
        .update(schema.profile)
        .set({
          preferencesJson: JSON.stringify(nextPrefs),
          interestText: compileInterestPrompt(nextPrefs),
          updatedAt: now,
        })
        .where(eq(schema.profile.id, DEFAULT_PROFILE_ID));
    } else if (action === "unpin") {
      const nextPrefs = normalizePreferencesInput({
        ...prefs,
        pinnedTags: prefs.pinnedTags.filter(
          (t) => t.toLowerCase() !== tag.toLowerCase(),
        ),
      });
      await db
        .update(schema.profile)
        .set({
          preferencesJson: JSON.stringify(nextPrefs),
          interestText: compileInterestPrompt(nextPrefs),
          updatedAt: now,
        })
        .where(eq(schema.profile.id, DEFAULT_PROFILE_ID));
    } else if (action === "mute") {
      const nextPrefs = normalizePreferencesInput({
        ...prefs,
        mutedTopics: [...prefs.mutedTopics, tag],
        pinnedTags: prefs.pinnedTags.filter(
          (t) => t.toLowerCase() !== tag.toLowerCase(),
        ),
      });
      await db
        .update(schema.profile)
        .set({
          preferencesJson: JSON.stringify(nextPrefs),
          interestText: compileInterestPrompt(nextPrefs),
          updatedAt: now,
        })
        .where(eq(schema.profile.id, DEFAULT_PROFILE_ID));
      await db
        .delete(schema.tagWeights)
        .where(eq(schema.tagWeights.tag, tag));
    }
  }

  const updatedProfile = await getProfileRow();
  const updatedPrefs = resolveProfilePreferences(updatedProfile);
  const tagWeights = await getTagWeightsList(updatedPrefs.pinnedTags);

  return {
    profile: mapProfileRowToDto(
      updatedProfile,
      Boolean(env.GEMINI_API_KEY?.trim()),
    ),
    tagWeights,
  };
});
