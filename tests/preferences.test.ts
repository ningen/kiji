import { describe, expect, it } from "vitest";
import { partitionCandidatesByDeliveryMode } from "../src/features/collection/pipeline";
import type { RawCandidateArticle } from "../src/features/collection/fetchers";
import {
  compileInterestPrompt,
  DEFAULT_INTEREST_PREFERENCES,
  parseOrMigratePreferences,
} from "../src/features/personalization/preferences";
import { computePersonalizedScore } from "../src/features/personalization/scoring";

describe("structured interest preferences & prompt compilation", () => {
  it("migrates legacy interest_text safely when preferences_json is null", () => {
    const prefs = parseOrMigratePreferences(
      null,
      "関心領域:\n・Rust と PostgreSQL の運用\n・Cloudflare Workers",
    );
    expect(prefs.topics.length).toBeGreaterThan(0);
    expect(prefs.boostKeywords).toContain("Rust");
    expect(prefs.boostKeywords).toContain("PostgreSQL");
    expect(prefs.translateEnglishByDefault).toBe(true);
  });

  it("compiles structured preferences and tag weights deterministically", () => {
    const prompt = compileInterestPrompt(
      {
        ...DEFAULT_INTEREST_PREFERENCES,
        pinnedTags: ["D1"],
      },
      {
        Cloudflare: 5.2,
        Web3: -4.1,
      },
    );

    expect(prompt).toContain("関心領域（優先度高）:");
    expect(prompt).toContain("バックエンド・DB設計");
    expect(prompt).toContain("特に重視するキーワード・タグ:");
    expect(prompt).toContain("D1");
    expect(prompt).toContain("避けたいもの:");
    expect(prompt).toContain("入門チュートリアル");
    expect(prompt).toContain("一次情報・設計のトレードオフ・実運用の知見を重視");
    expect(prompt).toContain("よく保存する傾向: Cloudflare");
    expect(prompt).toContain("スキップ傾向: Web3");
  });

  it("applies boostKeywordBonus, pinnedTagBonus, and mutedPenalty in computePersonalizedScore", () => {
    const prefs = {
      ...DEFAULT_INTEREST_PREFERENCES,
      boostKeywords: ["Cloudflare", "SQLite"],
      pinnedTags: ["D1"],
      mutedTopics: ["入門チュートリアル"],
    };

    const boosted = computePersonalizedScore({
      baseRelevance: 70,
      tags: ["D1", "Backend"],
      tagWeights: {},
      sourceWeight: 0,
      preferences: prefs,
      title: "Cloudflare D1 and SQLite read replicas",
      snippet: "Edge consistency",
    });

    const muted = computePersonalizedScore({
      baseRelevance: 70,
      tags: ["Tutorial"],
      tagWeights: {},
      sourceWeight: 0,
      preferences: prefs,
      title: "初心者向け 入門チュートリアル",
      snippet: "Step by step",
    });

    // +12 (Cloudflare + SQLite) + 8 (pinned D1) = +20
    expect(boosted).toBe(90);
    // -18 (muted 入門チュートリアル)
    expect(muted).toBe(52);
  });
});

describe("delivery mode partitioning (always vs curated)", () => {
  it("separates deliveryMode='always' personal blog items from curated items", () => {
    const makeCandidate = (
      id: string,
      deliveryMode: "always" | "curated",
    ): RawCandidateArticle => ({
      url: `https://example.com/${id}`,
      sourceId: deliveryMode === "always" ? "custom_blog" : "hn",
      sourceName: deliveryMode === "always" ? "Personal Blog" : "Hacker News",
      title: `Post ${id}`,
      snippet: "Snippet",
      rssContentHtml: null,
      language: "ja",
      publishedAt: "2026-12-07T00:00:00Z",
      baseSignal: 0.7,
      deliveryMode,
      isCustomSource: deliveryMode === "always",
    });

    const { alwaysCandidates, curatedCandidates } =
      partitionCandidatesByDeliveryMode([
        makeCandidate("1", "always"),
        makeCandidate("2", "curated"),
        makeCandidate("3", "always"),
      ]);

    expect(alwaysCandidates).toHaveLength(2);
    expect(curatedCandidates).toHaveLength(1);
    expect(alwaysCandidates.map((c) => c.title)).toEqual(["Post 1", "Post 3"]);
  });
});
