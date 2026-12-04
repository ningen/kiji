import type {
  ArticleCardDto,
  ArticleContentDto,
  ArticleDeepNote,
  CollectResultDto,
  FeedResponseDto,
  ProfileDto,
  SavedResponseDto,
  SourceDto,
  SwipeAction,
} from "../../shared/types";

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

  getProfile(): Promise<{ profile: ProfileDto; sources: SourceDto[] }> {
    return requestJson<{ profile: ProfileDto; sources: SourceDto[] }>(
      "/api/profile",
    );
  },

  updateProfile(interestText: string): Promise<{ profile: ProfileDto }> {
    return requestJson<{ profile: ProfileDto }>("/api/profile", {
      method: "PUT",
      body: JSON.stringify({ interestText }),
    });
  },

  toggleSource(id: string, enabled: boolean): Promise<{ sources: SourceDto[] }> {
    return requestJson<{ sources: SourceDto[] }>(
      `/api/sources/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ enabled }),
      },
    );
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
};
