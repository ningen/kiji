import { z } from "zod";
import type { InterestPreferences, InterestTopic } from "../../shared/types";

export const topicLevelSchema = z.enum(["high", "normal", "low"]);

export const interestTopicSchema = z.object({
  id: z.string().trim().min(1).max(60),
  label: z.string().trim().min(1).max(60),
  level: topicLevelSchema,
});

export const interestPreferencesSchema = z.object({
  topics: z.array(interestTopicSchema).max(20),
  boostKeywords: z.array(z.string().trim().min(1).max(40)).max(30),
  mutedTopics: z.array(z.string().trim().min(1).max(40)).max(30),
  pinnedTags: z.array(z.string().trim().min(1).max(40)).max(20),
  depthPreference: z.enum(["deep_primary", "balanced"]),
  translateEnglishByDefault: z.boolean(),
});

export const DEFAULT_INTEREST_PREFERENCES: InterestPreferences = {
  topics: [
    { id: "backend-db", label: "バックエンド・DB設計", level: "high" },
    { id: "ai-agents", label: "AI開発・エージェント", level: "high" },
    { id: "ui-ux", label: "UI/UX・デザイン審美眼", level: "high" },
    { id: "frontend", label: "フロントエンド実装", level: "normal" },
    { id: "funding-biz", label: "資金調達・ビジネス動向", level: "low" },
  ],
  boostKeywords: ["Cloudflare", "SQLite", "Claude", "個人開発"],
  mutedTopics: ["入門チュートリアル", "資金調達ニュース", "煽りまとめ"],
  pinnedTags: [],
  depthPreference: "deep_primary",
  translateEnglishByDefault: true,
};

export const PRESET_MUTED_SUGGESTIONS = [
  "入門チュートリアル",
  "資金調達ニュース",
  "煽りまとめ",
  "プレスリリース",
  "暗号資産・Web3",
  "イベント告知",
];

function cloneDefaultPreferences(): InterestPreferences {
  return {
    topics: DEFAULT_INTEREST_PREFERENCES.topics.map((t) => ({ ...t })),
    boostKeywords: [...DEFAULT_INTEREST_PREFERENCES.boostKeywords],
    mutedTopics: [...DEFAULT_INTEREST_PREFERENCES.mutedTopics],
    pinnedTags: [...DEFAULT_INTEREST_PREFERENCES.pinnedTags],
    depthPreference: DEFAULT_INTEREST_PREFERENCES.depthPreference,
    translateEnglishByDefault:
      DEFAULT_INTEREST_PREFERENCES.translateEnglishByDefault,
  };
}

/**
 * Safely parse preferences_json, or build a backward-compatible default
 * migrated from legacy interest_text when preferences_json is absent/invalid.
 */
export function parseOrMigratePreferences(
  preferencesJson: string | null | undefined,
  legacyInterestText?: string | null,
): InterestPreferences {
  if (preferencesJson) {
    try {
      const parsed = JSON.parse(preferencesJson);
      const validated = interestPreferencesSchema.safeParse(parsed);
      if (validated.success) {
        return validated.data;
      }
    } catch {
      // fall through to migration/defaults
    }
  }

  const base = cloneDefaultPreferences();

  // Best-effort extraction of extra keywords from legacy interest_text if customized
  if (legacyInterestText && legacyInterestText.trim()) {
    const knownTokens = [
      "Rust",
      "Go",
      "TypeScript",
      "Kubernetes",
      "PostgreSQL",
      "SQLite",
      "Cloudflare",
      "Claude",
      "Next.js",
      "React",
      "Nix",
    ];
    for (const token of knownTokens) {
      if (
        legacyInterestText.toLowerCase().includes(token.toLowerCase()) &&
        !base.boostKeywords.some(
          (k) => k.toLowerCase() === token.toLowerCase(),
        )
      ) {
        base.boostKeywords.push(token);
      }
    }
  }

  return base;
}

/**
 * Deterministically compiles structured InterestPreferences (+ optional learned tagWeights)
 * into a clean Japanese interest profile prompt for Gemini Tier 1 / 2 / 3.
 */
export function compileInterestPrompt(
  prefs: InterestPreferences,
  tagWeights?: Record<string, number>,
): string {
  const highTopics = prefs.topics.filter((t) => t.level === "high");
  const normalTopics = prefs.topics.filter((t) => t.level === "normal");
  const lowTopics = prefs.topics.filter((t) => t.level === "low");

  const lines: string[] = [];

  lines.push("関心領域（優先度高）:");
  if (highTopics.length > 0) {
    for (const t of highTopics) {
      lines.push(`・${t.label}`);
    }
  } else {
    lines.push("・ソフトウェアエンジニアリング全般");
  }

  if (normalTopics.length > 0) {
    lines.push("");
    lines.push("関心領域（標準）:");
    for (const t of normalTopics) {
      lines.push(`・${t.label}`);
    }
  }

  if (prefs.boostKeywords.length > 0 || prefs.pinnedTags.length > 0) {
    const combined = Array.from(
      new Set([...prefs.boostKeywords, ...prefs.pinnedTags]),
    );
    lines.push("");
    lines.push(`特に重視するキーワード・タグ: ${combined.join("、")}`);
  }

  const avoidList = [
    ...prefs.mutedTopics,
    ...lowTopics.map((t) => t.label),
  ];
  if (avoidList.length > 0) {
    lines.push("");
    lines.push("避けたいもの:");
    for (const item of Array.from(new Set(avoidList))) {
      lines.push(`・${item}`);
    }
  }

  lines.push("");
  if (prefs.depthPreference === "deep_primary") {
    lines.push(
      "記事の深さ・トーン: 一次情報・設計のトレードオフ・実運用の知見を重視し、表面的なまとめ記事は避ける。",
    );
  } else {
    lines.push(
      "記事の深さ・トーン: 一次情報と全体像のバランスを重視し、実務に役立つ解説を広く拾う。",
    );
  }

  if (tagWeights) {
    const entries = Object.entries(tagWeights);
    const liked = entries
      .filter(([, w]) => w >= 1.5)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([tag]) => tag);
    const disliked = entries
      .filter(([, w]) => w <= -1.5)
      .sort((a, b) => a[1] - b[1])
      .slice(0, 5)
      .map(([tag]) => tag);

    if (liked.length > 0 || disliked.length > 0) {
      lines.push("");
      lines.push("最近の読書傾向（自動学習）:");
      if (liked.length > 0) {
        lines.push(`・よく保存する傾向: ${liked.join("、")}`);
      }
      if (disliked.length > 0) {
        lines.push(`・スキップ傾向: ${disliked.join("、")}`);
      }
    }
  }

  return lines.join("\n");
}

export function createTopicId(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9\u3040-\u309f\u30a0-\u30ff\u4e00-\u9fff]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return slug || `topic-${Date.now()}`;
}

export function normalizePreferencesInput(
  prefs: InterestPreferences,
): InterestPreferences {
  const seenTopics = new Set<string>();
  const topics: InterestTopic[] = [];
  for (const t of prefs.topics) {
    const label = t.label.trim();
    if (!label || seenTopics.has(label.toLowerCase())) continue;
    seenTopics.add(label.toLowerCase());
    topics.push({
      id: t.id.trim() || createTopicId(label),
      label,
      level: t.level,
    });
  }

  const dedup = (arr: string[]) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of arr) {
      const cleaned = raw.trim().replace(/^#+/, "");
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(cleaned);
    }
    return out;
  };

  return {
    topics,
    boostKeywords: dedup(prefs.boostKeywords),
    mutedTopics: dedup(prefs.mutedTopics),
    pinnedTags: dedup(prefs.pinnedTags),
    depthPreference: prefs.depthPreference,
    translateEnglishByDefault: prefs.translateEnglishByDefault,
  };
}
