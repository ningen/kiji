import { describe, expect, it } from "vitest";
import {
  GEMINI_MODELS,
  evolveInterestProfile,
  filterAndTagCandidates,
  generateDeepNote,
  summarizeSelectedArticles,
  translateArticleHtml,
  translateArticleTitlesToJa,
} from "../src/features/llm/gemini";

function makeMockGeminiFetch(
  expectedModel: string,
  jsonPayload: unknown,
): typeof fetch {
  return async (input) => {
    const url = String(input);
    expect(url).toContain(`/models/${expectedModel}:generateContent`);
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify(jsonPayload) }],
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
}

describe("Gemini 3-tier model routing", () => {
  it("uses gemini-2.5-flash-lite for Tier 1 filtering & tagging", async () => {
    const res = await filterAndTagCandidates({
      apiKey: "test-key",
      interestProfile: "Backend, Cloudflare",
      tagWeights: { Backend: 2 },
      candidates: [
        {
          idx: 0,
          sourceName: "Cloudflare Blog",
          title: "D1 Internals",
          snippet: "SQLite at the edge",
          language: "en",
        },
      ],
      fetcher: makeMockGeminiFetch(GEMINI_MODELS.FILTER, {
        selected: [{ idx: 0, relevance: 92, tags: ["Backend", "Cloudflare"] }],
      }),
    });

    expect(GEMINI_MODELS.FILTER).toBe("gemini-2.5-flash-lite");
    expect(res).toEqual([
      { idx: 0, relevance: 92, tags: ["Backend", "Cloudflare"] },
    ]);
  });

  it("uses gemini-2.5-flash for Tier 2 summaries and EN->JA translation", async () => {
    expect(GEMINI_MODELS.SUMMARY).toBe("gemini-2.5-flash");

    const summaries = await summarizeSelectedArticles({
      apiKey: "test-key",
      interestProfile: "Backend",
      articles: [
        {
          idx: 0,
          sourceName: "Cloudflare Blog",
          title: "D1 Internals",
          snippet: "SQLite at the edge",
          language: "en",
        },
      ],
      fetcher: makeMockGeminiFetch(GEMINI_MODELS.SUMMARY, {
        items: [
          {
            idx: 0,
            titleJa: "D1 の内部設計",
            summaryJa: "エッジでSQLiteを安全に扱うための設計解説。",
            whyJa: "Cloudflare実運用に直結",
          },
        ],
      }),
    });
    expect(summaries[0]?.titleJa).toBe("D1 の内部設計");

    const translated = await translateArticleHtml({
      apiKey: "test-key",
      title: "D1 Internals",
      contentHtml: "<p>Hello world</p>",
      fetcher: makeMockGeminiFetch(GEMINI_MODELS.SUMMARY, {
        titleJa: "D1 の内部設計",
        translatedHtml: "<p>こんにちは世界</p>",
      }),
    });
    expect(translated).toEqual({
      titleJa: "D1 の内部設計",
      translatedHtml: "<p>こんにちは世界</p>",
    });

    const translatedTitles = await translateArticleTitlesToJa({
      apiKey: "test-key",
      articles: [
        {
          idx: 0,
          sourceName: "Hacker News",
          title: "SQLite at the Edge",
          summary: "エッジでのSQLite運用解説。",
        },
      ],
      fetcher: makeMockGeminiFetch(GEMINI_MODELS.SUMMARY, {
        items: [{ idx: 0, titleJa: "エッジ環境での SQLite 運用" }],
      }),
    });
    expect(translatedTitles).toEqual([
      { idx: 0, titleJa: "エッジ環境での SQLite 運用" },
    ]);
  });

  it("uses gemini-3.8-flash for Tier 3 deep-dive notes and profile evolution", async () => {
    expect(GEMINI_MODELS.DEEP).toBe("gemini-3.8-flash");

    const note = await generateDeepNote({
      apiKey: "test-key",
      interestProfile: "Backend",
      title: "D1 Internals",
      summary: "Summary",
      bodyText: "Full body text",
      fetcher: makeMockGeminiFetch(GEMINI_MODELS.DEEP, {
        core: "クエリ回数を減らすバッチ設計が鍵。",
        takeaway: "1ユースケース=1バッチで境界を切る。",
      }),
    });
    expect(note.core).toContain("バッチ設計");

    const evolved = await evolveInterestProfile({
      apiKey: "test-key",
      currentProfile: "関心領域:\n・Backend",
      savedExamples: [
        { title: "D1", source: "Cloudflare Blog", tags: ["Backend"] },
      ],
      skippedExamples: [],
      fetcher: makeMockGeminiFetch(GEMINI_MODELS.DEEP, {
        learningSummary: "最近は「Cloudflare D1」をよく保存しています。",
      }),
    });
    expect(evolved).toContain("Cloudflare D1");
  });

  it("falls back cleanly when primary model returns 404", async () => {
    const calledUrls: string[] = [];
    const fallbackFetch: typeof fetch = async (input) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes("gemini-3.8-flash")) {
        return new Response("Not Found", { status: 404 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      core: "フォールバック成功。",
                      takeaway: "404でも壊れない。",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const note = await generateDeepNote({
      apiKey: "test-key",
      interestProfile: "Backend",
      title: "D1 Internals",
      summary: "Summary",
      bodyText: null,
      fetcher: fallbackFetch,
    });

    expect(calledUrls).toHaveLength(2);
    expect(calledUrls[0]).toContain("gemini-3.8-flash");
    expect(calledUrls[1]).toContain("gemini-2.5-flash");
    expect(note.core).toBe("フォールバック成功。");
  });
});
