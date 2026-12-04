import { defineHandler } from "void";
import { env } from "void/env";
import { runCollectionPipeline } from "../../src/features/collection/pipeline";

export const POST = defineHandler(async () => {
  const result = await runCollectionPipeline({
    geminiApiKey: env.GEMINI_API_KEY,
    targetCount: 15,
  });
  return result;
});
