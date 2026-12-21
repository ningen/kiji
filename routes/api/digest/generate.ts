import { defineHandler } from "void";
import { env } from "void/env";
import {
  GeminiNotConfiguredError,
  GeminiUpstreamError,
} from "../../../src/features/llm/gemini";
import {
  MANUAL_GENERATION_TIME_BUDGET_MS,
  runDigestGeneration,
} from "../../../src/features/digest/generate";

export const POST = defineHandler(async (c) => {
  try {
    const result = await runDigestGeneration({
      geminiApiKey: env.GEMINI_API_KEY,
      generatedBy: "manual",
      timeBudgetMs: MANUAL_GENERATION_TIME_BUDGET_MS,
    });
    return result;
  } catch (err) {
    if (err instanceof GeminiNotConfiguredError) {
      return c.json({ error: "GEMINI_API_KEY が未設定です" }, 503);
    }
    if (err instanceof GeminiUpstreamError) {
      return c.json({ error: err.message }, 502);
    }
    return c.json({ error: "まとめ号の生成に失敗しました" }, 500);
  }
});
