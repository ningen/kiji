import { z } from "zod";
import type { ArticleDeepNote } from "../../shared/types";

export const GEMINI_MODELS = {
  /** Stage 1: Fast filtering, noise removal, and tagging (100 -> 15-20) */
  FILTER: "gemini-2.5-flash-lite",
  /** Stage 2: Natural Japanese summary, 1-line reason, and on-demand EN->JA translation */
  SUMMARY: "gemini-2.5-flash",
  /** Stage 3: Periodic interest profile evolution and on-demand deep-dive technical notes */
  DEEP: "gemini-3.8-flash",
} as const;

const MODEL_FALLBACKS: Record<GeminiModelName, readonly string[]> = {
  [GEMINI_MODELS.FILTER]: [
    GEMINI_MODELS.FILTER,
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
  ],
  [GEMINI_MODELS.SUMMARY]: [GEMINI_MODELS.SUMMARY, "gemini-3.8-flash"],
  [GEMINI_MODELS.DEEP]: [GEMINI_MODELS.DEEP, "gemini-2.5-flash"],
};

export type GeminiModelName =
  (typeof GEMINI_MODELS)[keyof typeof GEMINI_MODELS];

export class GeminiNotConfiguredError extends Error {
  constructor() {
    super("GEMINI_API_KEY is not configured");
    this.name = "GeminiNotConfiguredError";
  }
}

export class GeminiUpstreamError extends Error {
  readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = "GeminiUpstreamError";
    this.status = status;
  }
}

export async function callGeminiJson<T>(params: {
  model: GeminiModelName;
  apiKey: string;
  prompt: string;
  responseSchema: Record<string, unknown>;
  schema: z.ZodType<T>;
  temperature?: number;
  timeoutMs?: number;
  fetcher?: typeof fetch;
}): Promise<T> {
  const trimmedKey = params.apiKey.trim();
  if (!trimmedKey) {
    throw new GeminiNotConfiguredError();
  }

  const fetcher = params.fetcher ?? fetch;
  const candidateModels = MODEL_FALLBACKS[params.model] ?? [params.model];

  let response: Response | null = null;
  let activeModel: string = params.model;
  let lastErrorText = "";

  for (const modelName of candidateModels) {
    activeModel = modelName;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;
    const res = await fetcher(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": trimmedKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: params.prompt }] }],
        generationConfig: {
          temperature: params.temperature ?? 0.2,
          responseMimeType: "application/json",
          responseSchema: params.responseSchema,
        },
      }),
      ...(params.timeoutMs
        ? { signal: AbortSignal.timeout(params.timeoutMs) }
        : {}),
    });

    if (res.ok) {
      response = res;
      break;
    }

    lastErrorText = await res.text().catch(() => "");
    // Retry next fallback model only on 404 (model unavailable / deprecated)
    if (res.status !== 404) {
      throw new GeminiUpstreamError(
        `Gemini API (${modelName}) error ${res.status}: ${lastErrorText.slice(0, 300)}`,
        res.status >= 500 ? 502 : 400,
      );
    }
  }

  if (!response) {
    throw new GeminiUpstreamError(
      `Gemini API (${activeModel}) error 404: ${lastErrorText.slice(0, 300)}`,
      502,
    );
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  const rawText = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("")
    .trim();

  if (!rawText) {
    throw new GeminiUpstreamError(`Gemini (${params.model}) returned empty output`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new GeminiUpstreamError(`Gemini (${params.model}) returned invalid JSON`);
  }

  const validated = params.schema.safeParse(parsed);
  if (!validated.success) {
    throw new GeminiUpstreamError(
      `Gemini (${params.model}) schema mismatch: ${validated.error.message.slice(0, 200)}`,
    );
  }
  return validated.data;
}

export interface FilterCandidateInput {
  idx: number;
  sourceName: string;
  title: string;
  snippet: string;
  language: "en" | "ja";
}

export interface FilteredCandidateOutput {
  idx: number;
  relevance: number; // 0..100
  tags: string[]; // 1..3 short tags
}

const filterResponseSchema = z.object({
  selected: z.array(
    z.object({
      idx: z.number().int(),
      relevance: z.number(),
      tags: z.array(z.string()).max(3),
    }),
  ),
});

/**
 * Tier 1 (gemini-2.5-flash-lite):
 * Filter ~100 raw candidates down to top N high-signal articles with concise tags.
 */
export async function filterAndTagCandidates(params: {
  apiKey: string;
  interestProfile: string;
  tagWeights: Record<string, number>;
  candidates: FilterCandidateInput[];
  limit?: number;
  fetcher?: typeof fetch;
}): Promise<FilteredCandidateOutput[]> {
  const limit = params.limit ?? 18;
  const tagHint = Object.entries(params.tagWeights)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 20)
    .map(([tag, w]) => `${tag}:${w > 0 ? "+" : ""}${w.toFixed(1)}`)
    .join(", ");

  const listText = params.candidates
    .map(
      (c) =>
        `[${c.idx}] (${c.sourceName} / ${c.language}) ${c.title}${c.snippet ? ` — ${c.snippet.slice(0, 140)}` : ""}`,
    )
    .join("\n");

  const prompt = `あなたは技術記事の一次フィルタリング担当です。
以下のユーザー興味プロファイルと過去のタグ重みに基づき、候補記事リストからノイズ（入門チュートリアル、単なる資金調達・PRニュース、煽りまとめ、重複トピック）を除外し、最も読む価値が高い上位最大 ${limit} 件を選んでください。

# ユーザー興味プロファイル
${params.interestProfile}

# 学習済みタグ重み（正=好み、負=スキップ傾向）
${tagHint || "(まだ学習なし)"}

# 候補記事
${listText}

# ルール
- relevance は 0〜100 の整数（高いほどプロファイルに合致）
- tags は 2〜3 個の短い英語または日本語のカテゴリタグ（例: "Backend", "Cloudflare", "AI Dev", "Architecture", "Design", "UX", "DB", "Performance"）
- 同一トピックの重複は最も一次情報に近い1件だけ残す
- relevance 降順で最大 ${limit} 件を返す`;

  const result = await callGeminiJson({
    model: GEMINI_MODELS.FILTER,
    apiKey: params.apiKey,
    prompt,
    temperature: 0.1,
    fetcher: params.fetcher,
    schema: filterResponseSchema,
    responseSchema: {
      type: "OBJECT",
      properties: {
        selected: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              idx: { type: "INTEGER" },
              relevance: { type: "INTEGER" },
              tags: {
                type: "ARRAY",
                items: { type: "STRING" },
              },
            },
            required: ["idx", "relevance", "tags"],
          },
        },
      },
      required: ["selected"],
    },
  });

  return result.selected.slice(0, limit).map((item) => ({
    idx: item.idx,
    relevance: Math.max(0, Math.min(100, item.relevance)),
    tags: item.tags
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 3),
  }));
}

export interface SummarizeInput {
  idx: number;
  sourceName: string;
  title: string;
  snippet: string;
  language: "en" | "ja";
}

export interface SummarizedOutput {
  idx: number;
  titleJa: string;
  summaryJa: string;
  whyJa: string;
}

const summarizeResponseSchema = z.object({
  items: z.array(
    z.object({
      idx: z.number().int(),
      titleJa: z.string(),
      summaryJa: z.string(),
      whyJa: z.string(),
    }),
  ),
});

/**
 * Tier 2 (gemini-2.5-flash):
 * Generate natural Japanese title, 2-3 line summary, and 1-line selection reason.
 */
export async function summarizeSelectedArticles(params: {
  apiKey: string;
  interestProfile: string;
  articles: SummarizeInput[];
  fetcher?: typeof fetch;
}): Promise<SummarizedOutput[]> {
  if (params.articles.length === 0) return [];

  const listText = params.articles
    .map(
      (a) =>
        `[${a.idx}] (${a.sourceName} / ${a.language})\nTitle: ${a.title}\nExcerpt: ${a.snippet.slice(0, 500)}`,
    )
    .join("\n\n");

  const prompt = `あなたは落ち着いた編集者として、技術記事を日本語で簡潔に要約します。
煽り表現や絵文字、「この記事では〜」のような冗長な前置きは避け、紙の雑誌の短い紹介文のように自然な日本語で書いてください。

# ユーザー興味プロファイル
${params.interestProfile}

# 対象記事
${listText}

# 出力ルール
- titleJa: 英語など非日本語のタイトルは必ず自然な日本語に意訳すること（技術固有名詞・製品名・OSS名は英語のまま残してよいが、タイトル全体が英語のみにならないように自然な日本語にする）。すでに日本語のタイトルはそのまま活かす。
- summaryJa: 2〜3文（100〜160文字程度）の簡潔な日本語要約。中身と論点が具体的に伝わるように書く。
- whyJa: 選んだ理由を1行（20〜38文字程度、体言止めまたは簡潔な言い切り。例:「バックエンドのDB設計・Cloudflare実運用に直結」）。`;

  const result = await callGeminiJson({
    model: GEMINI_MODELS.SUMMARY,
    apiKey: params.apiKey,
    prompt,
    temperature: 0.25,
    fetcher: params.fetcher,
    schema: summarizeResponseSchema,
    responseSchema: {
      type: "OBJECT",
      properties: {
        items: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              idx: { type: "INTEGER" },
              titleJa: { type: "STRING" },
              summaryJa: { type: "STRING" },
              whyJa: { type: "STRING" },
            },
            required: ["idx", "titleJa", "summaryJa", "whyJa"],
          },
        },
      },
      required: ["items"],
    },
  });

  return result.items;
}

export interface TranslateTitleInput {
  idx: number;
  sourceName: string;
  title: string;
  summary?: string;
}

export interface TranslatedTitleOutput {
  idx: number;
  titleJa: string;
}

const translateTitlesResponseSchema = z.object({
  items: z.array(
    z.object({
      idx: z.number().int(),
      titleJa: z.string(),
    }),
  ),
});

/**
 * Tier 2 (gemini-2.5-flash):
 * Batch-translate existing non-Japanese article titles into natural Japanese.
 */
export async function translateArticleTitlesToJa(params: {
  apiKey: string;
  articles: TranslateTitleInput[];
  fetcher?: typeof fetch;
}): Promise<TranslatedTitleOutput[]> {
  if (params.articles.length === 0) return [];

  const listText = params.articles
    .map(
      (a) =>
        `[${a.idx}] (${a.sourceName}) ${a.title}${a.summary ? `\nSummary: ${a.summary.slice(0, 200)}` : ""}`,
    )
    .join("\n\n");

  const prompt = `あなたは技術雑誌の編集者です。以下の英語・非日本語の技術記事タイトルを、自然で簡潔な日本語タイトルに翻訳してください。

# 対象記事
${listText}

# ルール
- 技術固有名詞・製品名・OSS名（例: Cloudflare, SQLite, Rust, React）は英語のまま残してよい
- タイトル全体が英語のみにならないよう、必ず自然な日本語を含めること
- 煽り表現や絵文字、余計な記号は付けず、簡潔で落ち着いた日本語にする`;

  const result = await callGeminiJson({
    model: GEMINI_MODELS.SUMMARY,
    apiKey: params.apiKey,
    prompt,
    temperature: 0.2,
    fetcher: params.fetcher,
    schema: translateTitlesResponseSchema,
    responseSchema: {
      type: "OBJECT",
      properties: {
        items: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              idx: { type: "INTEGER" },
              titleJa: { type: "STRING" },
            },
            required: ["idx", "titleJa"],
          },
        },
      },
      required: ["items"],
    },
  });

  return result.items;
}

const translateResponseSchema = z.object({
  titleJa: z.string(),
  translatedHtml: z.string(),
});

export interface TranslatedArticleOutput {
  titleJa: string;
  translatedHtml: string;
}

/**
 * Tier 2 (gemini-2.5-flash):
 * On-demand translation of extracted English article title and HTML into clean Japanese.
 */
export async function translateArticleHtml(params: {
  apiKey: string;
  title: string;
  contentHtml: string;
  timeoutMs?: number;
  fetcher?: typeof fetch;
}): Promise<TranslatedArticleOutput> {
  // Trim very long articles so Workers latency stays well within bounds
  const truncatedHtml = params.contentHtml.slice(0, 28_000);

  const prompt = `以下の英語技術記事のタイトルとHTML本文を、自然で読みやすい日本語に翻訳してください。

# ルール
- titleJa: 記事タイトルの自然な日本語訳（技術固有名詞・製品名は英語のまま可。すでに日本語ならそのまま）
- translatedHtml: HTML構造（h2, h3, p, ul, ol, li, blockquote, pre, code, a, strong, em, img）をそのまま維持すること
- <pre> や <code> 内のソースコード・コマンド・識別子は翻訳せずそのまま残すこと
- 技術用語は無理に日本語化せず、日本のエンジニアが普段使う自然な表現にすること
- 余計な前置きや注釈は付けず、翻訳後のHTMLのみを返すこと

# 記事タイトル
${params.title}

# 原文HTML
${truncatedHtml}`;

  const result = await callGeminiJson({
    model: GEMINI_MODELS.SUMMARY,
    apiKey: params.apiKey,
    prompt,
    temperature: 0.15,
    timeoutMs: params.timeoutMs,
    fetcher: params.fetcher,
    schema: translateResponseSchema,
    responseSchema: {
      type: "OBJECT",
      properties: {
        titleJa: { type: "STRING" },
        translatedHtml: { type: "STRING" },
      },
      required: ["titleJa", "translatedHtml"],
    },
  });

  return {
    titleJa: result.titleJa.trim(),
    translatedHtml: result.translatedHtml,
  };
}

const deepNoteResponseSchema = z.object({
  core: z.string(),
  takeaway: z.string(),
});

/**
 * Tier 3 (gemini-2.5-pro):
 * On-demand deep-dive technical note (要点 + 設計・実務への持ち帰り).
 */
export async function generateDeepNote(params: {
  apiKey: string;
  interestProfile: string;
  title: string;
  summary: string;
  bodyText: string | null;
  fetcher?: typeof fetch;
}): Promise<ArticleDeepNote> {
  const excerpt = params.bodyText
    ? params.bodyText.slice(0, 12_000)
    : params.summary;

  const prompt = `あなたは経験豊富なプリンシパルエンジニアとして、以下の記事から実務に効く深掘り技術メモを作成してください。
絵文字や過剰な箇条書きは使わず、静かで密度の高い文章にしてください。

# 読者の興味プロファイル
${params.interestProfile}

# 記事タイトル
${params.title}

# 記事内容
${excerpt}

# 出力
- core（要点）: 記事の核心となる設計判断・技術的トレードオフを2〜3文（120〜200文字程度）で整理。
- takeaway（設計・実務への持ち帰り）: 読者のバックエンド設計・AI開発ワークフロー・UI審美眼のいずれかにどう活かせるかを2〜3文（120〜200文字程度）で具体化。`;

  return callGeminiJson({
    model: GEMINI_MODELS.DEEP,
    apiKey: params.apiKey,
    prompt,
    temperature: 0.3,
    fetcher: params.fetcher,
    schema: deepNoteResponseSchema,
    responseSchema: {
      type: "OBJECT",
      properties: {
        core: { type: "STRING" },
        takeaway: { type: "STRING" },
      },
      required: ["core", "takeaway"],
    },
  });
}

const learningSummaryResponseSchema = z.object({
  learningSummary: z.string(),
});

/**
 * Tier 3:
 * Generate a calm 1-sentence Japanese summary of recent reading/saving tendencies
 * WITHOUT silently overwriting the user's explicit structured preferences.
 */
export async function evolveInterestProfile(params: {
  apiKey: string;
  currentProfile: string;
  savedExamples: Array<{ title: string; source: string; tags: string[] }>;
  skippedExamples: Array<{ title: string; source: string; tags: string[] }>;
  fetcher?: typeof fetch;
}): Promise<string> {
  const savedText = params.savedExamples
    .map((a) => `- [${a.source}] ${a.title} (${a.tags.join(", ")})`)
    .join("\n");
  const skippedText = params.skippedExamples
    .map((a) => `- [${a.source}] ${a.title} (${a.tags.join(", ")})`)
    .join("\n");

  const prompt = `以下の直近の保存・スキップ履歴から、ユーザーの最近の読書傾向を静かで自然な日本語の1文にまとめてください。

# ユーザーの現在の設定（参考）
${params.currentProfile}

# 最近保存した記事
${savedText || "(なし)"}

# 最近スキップした記事
${skippedText || "(なし)"}

# ルール
- 1文（35〜70文字程度）で、具体的によく保存しているテーマやトピックを2つ程度挙げる
- 例: 「最近は「エッジDB設計」と「エージェント検証」をよく保存しています。」
- 絵文字や過剰な修飾は使わない`;

  const result = await callGeminiJson({
    model: GEMINI_MODELS.DEEP,
    apiKey: params.apiKey,
    prompt,
    temperature: 0.25,
    fetcher: params.fetcher,
    schema: learningSummaryResponseSchema,
    responseSchema: {
      type: "OBJECT",
      properties: {
        learningSummary: { type: "STRING" },
      },
      required: ["learningSummary"],
    },
  });

  return result.learningSummary.trim();
}
