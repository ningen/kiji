import { defineHandler } from "void";
import { env } from "void/env";
import { runCollectionPipeline } from "../../src/features/collection/pipeline";

export const POST = defineHandler(async (c) => {
  let waitUntil: ((promise: Promise<unknown>) => void) | undefined;
  try {
    const execCtx = c.executionCtx;
    if (execCtx && typeof execCtx.waitUntil === "function") {
      waitUntil = (promise) => execCtx.waitUntil(promise);
    }
  } catch {
    // executionCtx is unavailable outside Cloudflare Workers (e.g. local Vite dev)
  }

  const result = await runCollectionPipeline({
    geminiApiKey: env.GEMINI_API_KEY,
    targetCount: 15,
    prefetchMode: "background",
    waitUntil,
  });
  return result;
});
