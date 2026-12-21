import { defineScheduled } from "void";
import { env } from "void/env";
import { runCollectionPipeline } from "../src/features/collection/pipeline";
import { runDigestGeneration } from "../src/features/digest/generate";

// Daily at 06:00 JST (21:00 UTC)
export const cron = "0 21 * * *";

export default defineScheduled(async (_controller, _env, ctx) => {
  await runCollectionPipeline({
    geminiApiKey: env.GEMINI_API_KEY,
    targetCount: 15,
    prefetchMode: "sync",
    waitUntil: ctx?.waitUntil ? (promise) => ctx.waitUntil(promise) : undefined,
  });

  // The digest bundles saved-unread articles after collection has finished.
  // Keep collection success independent from digest generation failures.
  try {
    await runDigestGeneration({
      geminiApiKey: env.GEMINI_API_KEY,
      generatedBy: "cron",
    });
  } catch (err) {
    console.error(
      "digest generation failed:",
      err instanceof Error ? err.message : "unknown error",
    );
  }
});
