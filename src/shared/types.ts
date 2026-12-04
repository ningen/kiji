export type ArticleLanguage = "en" | "ja";
export type ArticleStatus = "unread" | "saved" | "skipped";
export type ContentStatus = "pending" | "extracted" | "fallback";
export type SourceKind = "API" | "RSS" | "Daily";
export type SwipeAction = "save" | "skip" | "undo";

export interface ArticleDeepNote {
  core: string;
  takeaway: string;
}

export interface ArticleCardDto {
  id: string;
  url: string;
  sourceId: string;
  sourceName: string;
  originalTitle: string;
  titleJa: string;
  summaryJa: string;
  whyJa: string;
  tags: string[];
  language: ArticleLanguage;
  publishedAt: string;
  collectedAt: string;
  score: number;
  status: ArticleStatus;
  decidedAt: string | null;
  contentStatus: ContentStatus;
  hasDeepNote: boolean;
  deepNote: ArticleDeepNote | null;
}

export interface ArticleContentDto {
  id: string;
  url: string;
  language: ArticleLanguage;
  contentStatus: ContentStatus;
  contentHtml: string | null;
  translatedHtml: string | null;
}

export interface SourceDto {
  id: string;
  name: string;
  kind: SourceKind;
  enabled: boolean;
  weight: number;
  sortOrder: number;
}

export interface ProfileDto {
  interestText: string;
  swipesSinceUpdate: number;
  lastCollectedAt: string | null;
  lastProfileUpdatedAt: string | null;
  updatedAt: string;
  geminiConfigured: boolean;
}

export interface FeedResponseDto {
  dateLabel: string;
  totalCount: number;
  completedCount: number;
  cards: ArticleCardDto[];
  lastCollectedAt: string | null;
}

export interface SavedResponseDto {
  items: ArticleCardDto[];
}

export interface CollectResultDto {
  fetchedCandidates: number;
  selectedCount: number;
  insertedCount: number;
  usedGemini: boolean;
  lastCollectedAt: string;
}
