import { defineScheduled } from "void";
import { env } from "void/env";
import { runCollectionPipeline } from "../src/features/collection/pipeline";

// Daily at 06:00 JST (21:00 UTC)
export const cron = "0 21 * * *";

export default defineScheduled(async (_controller, _env, ctx) => {
  await runCollectionPipeline({
    geminiApiKey: env.GEMINI_API_KEY,
    targetCount: 15,
    prefetchMode: "sync",
    waitUntil: ctx?.waitUntil ? (promise) => ctx.waitUntil(promise) : undefined,
  });
});
