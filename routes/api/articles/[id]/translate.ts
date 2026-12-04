import { defineHandler } from "void";
import { db, eq } from "void/db";
import { env } from "void/env";
import * as schema from "../../../../db/schema";
import {
  GeminiNotConfiguredError,
  GeminiUpstreamError,
  translateArticleHtml,
  translateArticleTitlesToJa,
} from "../../../../src/features/llm/gemini";
import { extractArticleContent } from "../../../../src/features/reader/extractor";
import { sanitizeReaderHtml } from "../../../../src/features/reader/sanitize";
import {
  hasJapaneseText,
  needsJapaneseTitle,
} from "../../../../src/shared/language";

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

  // Return cached translation if already generated (backfilling titleJa if still English)
  if (article.translatedHtml) {
    let titleJa = article.titleJa;
    if (needsJapaneseTitle(article) && env.GEMINI_API_KEY?.trim()) {
      try {
        const translatedTitles = await translateArticleTitlesToJa({
          apiKey: env.GEMINI_API_KEY,
          articles: [
            {
              idx: 0,
              sourceName: article.sourceName,
              title: article.originalTitle,
              summary: article.summaryJa,
            },
          ],
        });
        const candidateTitle = translatedTitles[0]?.titleJa?.trim();
        if (candidateTitle && hasJapaneseText(candidateTitle)) {
          titleJa = candidateTitle;
          await db
            .update(schema.articles)
            .set({ titleJa })
            .where(eq(schema.articles.id, id));
        }
      } catch {
        // Keep cached body usable even if title backfill fails
      }
    }

    return { translatedHtml: article.translatedHtml, titleJa, cached: true };
  }

  let contentHtml = article.contentHtml;
  if (!contentHtml && article.contentStatus === "pending") {
    const extracted = await extractArticleContent({
      url: article.url,
      rssContentHtml: article.rssContentHtml,
    });
    contentHtml = extracted.contentHtml;
    await db
      .update(schema.articles)
      .set({
        contentStatus: extracted.status,
        contentHtml: extracted.contentHtml,
        contentText: extracted.contentText,
      })
      .where(eq(schema.articles.id, id));
  }

  if (!contentHtml) {
    return c.json(
      { error: "本文を取得できない記事のため翻訳できません" },
      422,
    );
  }

  try {
    const translated = await translateArticleHtml({
      apiKey: env.GEMINI_API_KEY ?? "",
      title: article.originalTitle,
      contentHtml,
    });
    const safeHtml = sanitizeReaderHtml(translated.translatedHtml, article.url);
    const shouldUpdateTitle =
      needsJapaneseTitle(article) &&
      Boolean(translated.titleJa) &&
      hasJapaneseText(translated.titleJa);
    const nextTitleJa = shouldUpdateTitle
      ? translated.titleJa
      : article.titleJa;

    await db
      .update(schema.articles)
      .set({
        translatedHtml: safeHtml,
        ...(shouldUpdateTitle ? { titleJa: nextTitleJa } : {}),
      })
      .where(eq(schema.articles.id, id));

    return { translatedHtml: safeHtml, titleJa: nextTitleJa, cached: false };
  } catch (err) {
    if (err instanceof GeminiNotConfiguredError) {
      return c.json({ error: "GEMINI_API_KEY が未設定です" }, 503);
    }
    if (err instanceof GeminiUpstreamError) {
      return c.json({ error: err.message }, 502);
    }
    return c.json({ error: "翻訳に失敗しました" }, 500);
  }
});
