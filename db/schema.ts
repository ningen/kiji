import { integer, real, sqliteTable, text } from "void/schema-d1";

export const profile = sqliteTable("profile", {
  id: text("id").primaryKey(),
  interestText: text("interest_text").notNull(),
  swipesSinceUpdate: integer("swipes_since_update").notNull().default(0),
  lastCollectedAt: text("last_collected_at"),
  lastProfileUpdatedAt: text("last_profile_updated_at"),
  updatedAt: text("updated_at").notNull(),
});

export const sources = sqliteTable("sources", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(), // 'API' | 'RSS' | 'Daily'
  enabled: integer("enabled").notNull().default(1),
  weight: real("weight").notNull().default(0),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const articles = sqliteTable("articles", {
  id: text("id").primaryKey(),
  url: text("url").notNull().unique(),
  sourceId: text("source_id").notNull(),
  sourceName: text("source_name").notNull(),
  originalTitle: text("original_title").notNull(),
  titleJa: text("title_ja").notNull(),
  summaryJa: text("summary_ja").notNull(),
  whyJa: text("why_ja").notNull(),
  tagsJson: text("tags_json").notNull().default("[]"),
  language: text("language").notNull().default("en"), // 'en' | 'ja'
  publishedAt: text("published_at").notNull(),
  collectedAt: text("collected_at").notNull(),
  score: real("score").notNull().default(0),
  status: text("status").notNull().default("unread"), // 'unread' | 'saved' | 'skipped'
  decidedAt: text("decided_at"),
  rssContentHtml: text("rss_content_html"),
  contentHtml: text("content_html"),
  contentText: text("content_text"),
  contentStatus: text("content_status").notNull().default("pending"), // 'pending' | 'extracted' | 'fallback'
  translatedHtml: text("translated_html"),
  deepCoreJa: text("deep_core_ja"),
  deepTakeawayJa: text("deep_takeaway_ja"),
});

export const tagWeights = sqliteTable("tag_weights", {
  tag: text("tag").primaryKey(),
  weight: real("weight").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});

export const swipeEvents = sqliteTable("swipe_events", {
  id: text("id").primaryKey(),
  articleId: text("article_id")
    .notNull()
    .references(() => articles.id, { onDelete: "cascade" }),
  action: text("action").notNull(), // 'save' | 'skip'
  createdAt: text("created_at").notNull(),
});
