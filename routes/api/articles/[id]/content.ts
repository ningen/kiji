import { defineHandler } from "void";
import { db, eq } from "void/db";
import * as schema from "../../../../db/schema";
import { extractArticleContent } from "../../../../src/features/reader/extractor";
import type {
  ArticleContentDto,
  ArticleLanguage,
  ContentStatus,
} from "../../../../src/shared/types";

export const GET = defineHandler(async (c) => {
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

  // Return cached extraction result if already processed
  if (article.contentStatus !== "pending") {
    const response: ArticleContentDto = {
      id: article.id,
      url: article.url,
      language: (article.language === "ja" ? "ja" : "en") as ArticleLanguage,
      contentStatus: article.contentStatus as ContentStatus,
      contentHtml: article.contentHtml ?? null,
      translatedHtml: article.translatedHtml ?? null,
    };
    return response;
  }

  // Run 3-stage extraction and cache in D1
  const extracted = await extractArticleContent({
    url: article.url,
    rssContentHtml: article.rssContentHtml,
  });

  await db
    .update(schema.articles)
    .set({
      contentStatus: extracted.status,
      contentHtml: extracted.contentHtml,
      contentText: extracted.contentText,
    })
    .where(eq(schema.articles.id, id));

  const response: ArticleContentDto = {
    id: article.id,
    url: article.url,
    language: (article.language === "ja" ? "ja" : "en") as ArticleLanguage,
    contentStatus: extracted.status,
    contentHtml: extracted.contentHtml,
    translatedHtml: article.translatedHtml ?? null,
  };
  return response;
});
