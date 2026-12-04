import { defineHandler } from "void";
import { db, eq } from "void/db";
import { env } from "void/env";
import * as schema from "../../../../db/schema";
import {
  GeminiNotConfiguredError,
  GeminiUpstreamError,
  generateDeepNote,
} from "../../../../src/features/llm/gemini";
import { extractArticleContent } from "../../../../src/features/reader/extractor";
import { getProfileRow } from "../../../../src/server/bootstrap";

export const POST = defineHandler(async (c) => {
  const id = c.req.param("id");
  if (!id) {
    return c.json({ error: "Missing article id" }, 400);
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

  if (article.deepCoreJa && article.deepTakeawayJa) {
    return {
      deepNote: {
        core: article.deepCoreJa,
        takeaway: article.deepTakeawayJa,
      },
      cached: true,
    };
  }

  // Opportunistically extract body text if still pending so Pro gets richer context
  let bodyText = article.contentText;
  if (!bodyText && article.contentStatus === "pending") {
    const extracted = await extractArticleContent({
      url: article.url,
      rssContentHtml: article.rssContentHtml,
    });
    bodyText = extracted.contentText;
    await db
      .update(schema.articles)
      .set({
        contentStatus: extracted.status,
        contentHtml: extracted.contentHtml,
        contentText: extracted.contentText,
      })
      .where(eq(schema.articles.id, id));
  }

  const profileRow = await getProfileRow();

  try {
    const deepNote = await generateDeepNote({
      apiKey: env.GEMINI_API_KEY ?? "",
      interestProfile: profileRow.interestText,
      title: article.titleJa || article.originalTitle,
      summary: article.summaryJa,
      bodyText,
    });

    await db
      .update(schema.articles)
      .set({
        deepCoreJa: deepNote.core,
        deepTakeawayJa: deepNote.takeaway,
      })
      .where(eq(schema.articles.id, id));

    return { deepNote, cached: false };
  } catch (err) {
    if (err instanceof GeminiNotConfiguredError) {
      return c.json({ error: "GEMINI_API_KEY が未設定です" }, 503);
    }
    if (err instanceof GeminiUpstreamError) {
      return c.json({ error: err.message }, 502);
    }
    return c.json({ error: "深掘りメモの生成に失敗しました" }, 500);
  }
});
