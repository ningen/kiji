import type {
  ArticleCardDto,
  ArticleContentDto,
  ArticleDeepNote,
  CollectResultDto,
  DiscoveredFeedDto,
  FeedResponseDto,
  InterestPreferences,
  ProfileDto,
  ProfileResponseDto,
  SavedResponseDto,
  SourceDeliveryMode,
  SourceDto,
  SourceLanguageHint,
  SwipeAction,
  TagWeightDto,
} from "../../shared/types";
import type {
  DigestGenerateResultDto,
  DigestResponseDto,
} from "../../shared/digest";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(data?.error || `Request failed (${res.status})`);
  }

  return (await res.json()) as T;
}

export const kijiApi = {
  getFeed(): Promise<FeedResponseDto> {
    return requestJson<FeedResponseDto>("/api/feed");
  },

  getSaved(): Promise<SavedResponseDto> {
    return requestJson<SavedResponseDto>("/api/saved");
  },

  getProfile(): Promise<ProfileResponseDto> {
    return requestJson<ProfileResponseDto>("/api/profile");
  },

  updatePreferences(
    preferences: InterestPreferences,
  ): Promise<{ profile: ProfileDto; tagWeights: TagWeightDto[] }> {
    return requestJson<{ profile: ProfileDto; tagWeights: TagWeightDto[] }>(
      "/api/profile",
      {
        method: "PUT",
        body: JSON.stringify({ preferences }),
      },
    );
  },

  updateTagAction(params: {
    action: "pin" | "unpin" | "reset" | "mute" | "reset_all";
    tag?: string;
  }): Promise<{ profile: ProfileDto; tagWeights: TagWeightDto[] }> {
    return requestJson<{ profile: ProfileDto; tagWeights: TagWeightDto[] }>(
      "/api/profile/tags",
      {
        method: "PATCH",
        body: JSON.stringify(params),
      },
    );
  },

  discoverSource(url: string): Promise<DiscoveredFeedDto> {
    return requestJson<DiscoveredFeedDto>("/api/sources/discover", {
      method: "POST",
      body: JSON.stringify({ url }),
    });
  },

  addCustomSource(params: {
    name: string;
    feedUrl: string;
    siteUrl?: string | null;
    deliveryMode: SourceDeliveryMode;
    languageHint: SourceLanguageHint;
  }): Promise<{
    source: SourceDto;
    sources: SourceDto[];
    insertedCount: number;
  }> {
    return requestJson<{
      source: SourceDto;
      sources: SourceDto[];
      insertedCount: number;
    }>("/api/sources", {
      method: "POST",
      body: JSON.stringify(params),
    });
  },

  updateSource(
    id: string,
    patch: {
      enabled?: boolean;
      name?: string;
      deliveryMode?: SourceDeliveryMode;
      languageHint?: SourceLanguageHint;
    },
  ): Promise<{ sources: SourceDto[] }> {
    return requestJson<{ sources: SourceDto[] }>(
      `/api/sources/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(patch),
      },
    );
  },

  deleteSource(id: string): Promise<{ sources: SourceDto[] }> {
    return requestJson<{ sources: SourceDto[] }>(
      `/api/sources/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
      },
    );
  },

  retrySource(id: string): Promise<{
    source: SourceDto;
    sources: SourceDto[];
    insertedCount: number;
    error: string | null;
  }> {
    return requestJson<{
      source: SourceDto;
      sources: SourceDto[];
      insertedCount: number;
      error: string | null;
    }>(`/api/sources/${encodeURIComponent(id)}/retry`, {
      method: "POST",
    });
  },

  swipeArticle(
    id: string,
    action: SwipeAction,
  ): Promise<{ article: ArticleCardDto; profileAutoUpdated: boolean }> {
    return requestJson<{ article: ArticleCardDto; profileAutoUpdated: boolean }>(
      `/api/articles/${encodeURIComponent(id)}/swipe`,
      {
        method: "POST",
        body: JSON.stringify({ action }),
      },
    );
  },

  sendTopicFeedback(
    id: string,
    sentiment: "more" | "less",
    revert = false,
  ): Promise<{
    ok: boolean;
    tags: string[];
    delta: number;
    tagWeights: TagWeightDto[];
  }> {
    return requestJson<{
      ok: boolean;
      tags: string[];
      delta: number;
      tagWeights: TagWeightDto[];
    }>(`/api/articles/${encodeURIComponent(id)}/feedback`, {
      method: "POST",
      body: JSON.stringify({ sentiment, revert }),
    });
  },

  getArticleContent(id: string): Promise<ArticleContentDto> {
    return requestJson<ArticleContentDto>(
      `/api/articles/${encodeURIComponent(id)}/content`,
    );
  },

  translateArticle(
    id: string,
  ): Promise<{ translatedHtml: string; titleJa?: string; cached: boolean }> {
    return requestJson<{
      translatedHtml: string;
      titleJa?: string;
      cached: boolean;
    }>(`/api/articles/${encodeURIComponent(id)}/translate`, { method: "POST" });
  },

  generateDeepNote(
    id: string,
  ): Promise<{ deepNote: ArticleDeepNote; cached: boolean }> {
    return requestJson<{ deepNote: ArticleDeepNote; cached: boolean }>(
      `/api/articles/${encodeURIComponent(id)}/deep-note`,
      { method: "POST" },
    );
  },

  triggerCollect(): Promise<CollectResultDto> {
    return requestJson<CollectResultDto>("/api/collect", { method: "POST" });
  },

  getDigest(): Promise<DigestResponseDto> {
    return requestJson<DigestResponseDto>("/api/digest");
  },

  generateDigest(): Promise<DigestGenerateResultDto> {
    return requestJson<DigestGenerateResultDto>("/api/digest/generate", {
      method: "POST",
    });
  },

  setDigestRead(
    articleIds: string[],
    read: boolean,
  ): Promise<{ ok: boolean; updatedCount: number }> {
    return requestJson<{ ok: boolean; updatedCount: number }>(
      "/api/digest/read",
      {
        method: "POST",
        body: JSON.stringify({ articleIds, read }),
      },
    );
  },
};
