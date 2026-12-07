export type ArticleLanguage = "en" | "ja";
export type ArticleStatus = "unread" | "saved" | "skipped";
export type ContentStatus = "pending" | "extracted" | "fallback";
export type SourceKind = "API" | "RSS" | "Daily";
export type SourceDeliveryMode = "always" | "curated";
export type SourceLanguageHint = "ja" | "en" | "auto";
export type SwipeAction = "save" | "skip" | "undo" | "unsave" | "mark_read" | "mark_unread";
export type TopicLevel = "high" | "normal" | "low";

export interface InterestTopic {
  id: string;
  label: string;
  level: TopicLevel;
}

export interface InterestPreferences {
  topics: InterestTopic[];
  boostKeywords: string[];
  mutedTopics: string[];
  pinnedTags: string[];
  depthPreference: "deep_primary" | "balanced";
  translateEnglishByDefault: boolean;
}

export interface TagWeightDto {
  tag: string;
  weight: number;
  updatedAt: string;
  pinned: boolean;
}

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
  isRead: boolean;
  decidedAt: string | null;
  contentStatus: ContentStatus;
  hasDeepNote: boolean;
  deepNote: ArticleDeepNote | null;
  isCustomSource: boolean;
  deliveryMode: SourceDeliveryMode;
  estimatedReadMinutes: number;
  hasTranslatedHtml: boolean;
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
  isCustom: boolean;
  feedUrl: string | null;
  siteUrl: string | null;
  iconUrl: string | null;
  deliveryMode: SourceDeliveryMode;
  languageHint: SourceLanguageHint;
  lastFetchedAt: string | null;
  lastError: string | null;
  subtitle?: string;
}

export interface DiscoveredFeedDto {
  siteName: string;
  feedUrl: string;
  siteUrl: string;
  languageHint: "ja" | "en";
  isHatenaBlog: boolean;
  detectedPathLabel: string;
  previewArticles: Array<{
    title: string;
    url: string;
    publishedAt: string;
  }>;
}

export interface ProfileDto {
  interestText: string;
  preferences: InterestPreferences;
  learningSummary: string | null;
  swipesSinceUpdate: number;
  lastCollectedAt: string | null;
  lastProfileUpdatedAt: string | null;
  updatedAt: string;
  geminiConfigured: boolean;
}

export interface ProfileResponseDto {
  profile: ProfileDto;
  sources: SourceDto[];
  tagWeights: TagWeightDto[];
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
