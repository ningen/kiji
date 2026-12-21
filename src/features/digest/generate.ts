import { z } from "zod";
import { and, db, desc, eq, inArray, or, type BatchItem } from "void/db";
import * as schema from "../../../db/schema";
import { getJstParts } from "../../shared/time";
import type {
  DigestArticleFigure,
  DigestGenerateResultDto,
  DigestMap,
} from "../../shared/digest";
import {
  buildFallbackDigestMap,
  buildFallbackFigure,
  sanitizeArticleFigure,
  sanitizeDigestMap,
  type DigestMapArticleRef,
} from "./figure";
import { planGeminiCallBudget } from "./deadline";
import { resolveCheckedAt } from "./items";
import {
  GEMINI_MODELS,
  GeminiNotConfiguredError,
  callGeminiJson,
} from "../llm/gemini";
import { ensureSeeded } from "../../server/bootstrap";

export const MAX_DIGEST_ARTICLES = 12;
export const MANUAL_GENERATION_TIME_BUDGET_MS = 55_000;
const MAX_ARTICLE_PROMPT_CHARS = 12_000;

const stringArraySchema = {
  type: "ARRAY",
  items: { type: "STRING" },
} as const;

const barGroupsResponseSchema = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      title: { type: "STRING" },
      unit: { type: "STRING" },
      items: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            label: { type: "STRING" },
            value: { type: "NUMBER" },
            unit: { type: "STRING" },
            quote: { type: "STRING" },
            highlight: { type: "BOOLEAN" },
          },
          required: ["label", "value", "unit", "quote", "highlight"],
        },
      },
    },
    required: ["title", "unit", "items"],
  },
} as const;

const articleFigureResponseSchema = {
  type: "OBJECT",
  properties: {
    articleType: { type: "STRING" },
    type: {
      type: "STRING",
      enum: [
        "compare",
        "bars",
        "causal",
        "flow",
        "before_after",
        "argument",
        "relations",
        "none",
      ],
    },
    confidence: { type: "NUMBER" },
    label: { type: "STRING" },
    unit: { type: "STRING" },
    conclusion: { type: "STRING" },
    summaryLines: stringArraySchema,
    compare: {
      type: "OBJECT",
      properties: {
        columns: stringArraySchema,
        rows: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              label: { type: "STRING" },
              cells: stringArraySchema,
              quote: { type: "STRING" },
              focus: { type: "BOOLEAN" },
            },
            required: ["label", "cells", "quote", "focus"],
          },
        },
        bars: barGroupsResponseSchema,
      },
      required: ["columns", "rows", "bars"],
    },
    bars: {
      type: "OBJECT",
      properties: {
        groups: barGroupsResponseSchema,
      },
      required: ["groups"],
    },
    causal: {
      type: "OBJECT",
      properties: {
        chain: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              label: { type: "STRING" },
              text: { type: "STRING" },
              role: {
                type: "STRING",
                enum: ["origin", "middle", "impact"],
              },
            },
            required: ["label", "text", "role"],
          },
        },
        timeline: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              time: { type: "STRING" },
              text: { type: "STRING" },
              tone: { type: "STRING", enum: ["neutral", "warn", "ok"] },
            },
            required: ["time", "text", "tone"],
          },
        },
        quotes: stringArraySchema,
      },
      required: ["chain", "timeline", "quotes"],
    },
    flow: {
      type: "OBJECT",
      properties: {
        steps: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              title: { type: "STRING" },
              sub: { type: "STRING" },
              key: { type: "BOOLEAN" },
            },
            required: ["title", "sub", "key"],
          },
        },
      },
      required: ["steps"],
    },
    before_after: {
      type: "OBJECT",
      properties: {
        items: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              topic: { type: "STRING" },
              before: { type: "STRING" },
              after: { type: "STRING" },
            },
            required: ["topic", "before", "after"],
          },
        },
        quotes: stringArraySchema,
      },
      required: ["items", "quotes"],
    },
    argument: {
      type: "OBJECT",
      properties: {
        claim: { type: "STRING" },
        evidence: stringArraySchema,
        counterpoints: stringArraySchema,
        verdict: { type: "STRING" },
        quotes: stringArraySchema,
      },
      required: ["claim", "evidence", "counterpoints", "verdict", "quotes"],
    },
    relations: {
      type: "OBJECT",
      properties: {
        items: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              from: { type: "STRING" },
              relation: { type: "STRING" },
              to: { type: "STRING" },
              note: { type: "STRING" },
              tone: { type: "STRING", enum: ["teal", "coral"] },
            },
            required: ["from", "relation", "to", "note", "tone"],
          },
        },
        quotes: stringArraySchema,
      },
      required: ["items", "quotes"],
    },
    none: {
      type: "OBJECT",
      properties: {
        reason: { type: "STRING" },
        quote: { type: "STRING" },
        points: stringArraySchema,
      },
      required: ["reason", "quote", "points"],
    },
  },
  required: ["articleType", "type", "confidence", "label", "conclusion", "summaryLines"],
} as const;

const digestMapResponseSchema = {
  type: "OBJECT",
  properties: {
    groups: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          tone: { type: "STRING", enum: ["teal", "coral", "gray"] },
          articleIds: stringArraySchema,
        },
        required: ["name", "tone", "articleIds"],
      },
    },
    relations: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          kind: { type: "STRING", enum: ["followup", "conflict", "related"] },
          fromArticleId: { type: "STRING" },
          toArticleId: { type: "STRING" },
          description: { type: "STRING" },
        },
        required: ["kind", "fromArticleId", "toArticleId", "description"],
      },
    },
  },
  required: ["groups", "relations"],
} as const;

function stripHtml(html: string | null | undefined): string {
  if (!html) return "";
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export interface DigestArticleSource {
  id: string;
  titleJa: string;
  originalTitle: string;
  sourceName: string;
  summaryJa: string;
  contentText: string | null;
  translatedHtml: string | null;
  rssContentHtml: string | null;
  deepCoreJa: string | null;
}

export function buildArticlePromptText(article: DigestArticleSource): {
  bodyText: string;
  validationText: string;
} {
  const extracted =
    (article.contentText && article.contentText.trim()) ||
    stripHtml(article.translatedHtml) ||
    stripHtml(article.rssContentHtml) ||
    "";
  const baseBody =
    extracted.length >= 40
      ? extracted
      : [article.summaryJa, extracted].filter(Boolean).join(" ");
  const bodyText = baseBody.slice(0, MAX_ARTICLE_PROMPT_CHARS);
  const validationText = [
    article.titleJa,
    article.originalTitle,
    article.sourceName,
    article.summaryJa,
    article.deepCoreJa ?? "",
    bodyText,
  ]
    .filter(Boolean)
    .join("\n");
  return { bodyText, validationText };
}

export async function generateArticleFigureWithGemini(params: {
  apiKey: string;
  article: DigestArticleSource;
  fetcher?: typeof fetch;
  timeoutMs?: number;
}): Promise<DigestArticleFigure> {
  const { bodyText, validationText } = buildArticlePromptText(params.article);

  const prompt = `あなたは日本語の技術誌の図解編集者です。以下の記事だけを根拠に、記事1本分の「図解1枚」と「1行結論」「3行要約」を構造化JSONで作成してください。

# 記事
タイトル: ${params.article.titleJa}
元タイトル: ${params.article.originalTitle}
ソース: ${params.article.sourceName}
要約: ${params.article.summaryJa}

# 本文（抜粋）
${bodyText}

# 図の型（type）
- compare: 複数対象の比較表 + 数値バー。compare.columns は最大2列の指標名（行ラベル列と合わせて表は最大3列）、rows は最大5行、bars は1〜2グループ。
- bars: 数値バーのみ。bars.groups に1〜2グループ（各グループ最大6項目）。
- causal: 因果チェーン（最大6ノード）+ 縦タイムライン（最大7点、時刻は本文にあるものだけ）。
- flow: 手順・仕組みの縦フローチャート（2〜6ステップ）。
- before_after: 変更前後の対比（最大5項目）。
- argument: 論点マップ（claim: 主張、evidence: 根拠 1〜3項目、counterpoints: 反論・懸念 1〜3項目、verdict: 筆者の線引き）。
- relations: エンティティ同士の関係リスト（最大6項目）。
- none: 図にすべき定型構造がない場合のフォールバック。エッセイ、意見、感想、単一概念の解説などは無理に図にせず none を選ぶ。

# 型選択と確信度
- type は上記 enum から1つだけ選ぶ。記事タイプ判定（articleType: 例「障害ポストモーテム」「ベンチマーク」「リリースノート」「仕組み解説」「設計論」「業界動向」「読み物」、20文字以内）も行う。
- confidence は 0〜1。型や構造が本文から明確に読み取れない、または複数の型に曖昧にまたがる場合は 0.55 未満にし、type を none にする。
- 要素が少なすぎる、無理に図にすると情報が抜け落ちる場合も none にする。

# 数値のルール（厳守）
- 数値を含むバー/表の行には必ず本文からの原文抜粋 quote を付ける。quote は本文に実在する文字列を改変せずに使う（言い換え・要約・計算禁止）。
- バーの value と quote に含まれる数値、表の cells と quote に含まれる数値は一致させる。本文に存在しない数値・推測した数値・換算した数値は入れない。
- 数値の根拠が示せないバー/表の行は入れない。結果として bars/compare の要素が残らない場合は type を none にする。
- 因果・フロー・対比・論点・関係でも、本文にない数値は書かない。

# 要素数と文字数の上限
- チェーン/ステップ/関係リスト/バー項目は最大6、表は最大5行×3列、タイムライン最大7点。
- ラベルは24文字以内、本文系テキストは48文字以内、根拠1項目は16〜20文字程度、結論は100文字以内。
- summaryLines はちょうど3項目、各90文字以内。日本語・簡潔・煽りなし・絵文字なし。
- conclusion は記事の核心を1行（100文字以内）。「この記事では」等の前置きは不要。
- 図に使った引用は quotes に最大2件入れる（causal/before_after/argument/relations）。bars/compare は各データに quote を付ける。

# none の場合
none: { reason: 図にしなかった理由（「図解失敗」等の表現は使わず、構造がない/確信度が低い等を説明）, quote: 本文から印象的な原文抜粋, points: 要点2〜3個 } を埋める。

# 出力
必ず次の形式のJSONオブジェクトのみを返す。type に選んだ型のプロパティ（compare/bars/causal/flow/before_after/argument/relations/none）だけを埋め、他は省略してよい。`;

  const result = await callGeminiJson<unknown>({
    model: GEMINI_MODELS.SUMMARY,
    apiKey: params.apiKey,
    prompt,
    temperature: 0.15,
    timeoutMs: params.timeoutMs ?? 45_000,
    fetcher: params.fetcher,
    schema: z.unknown(),
    responseSchema: articleFigureResponseSchema as unknown as Record<
      string,
      unknown
    >,
  });

  return sanitizeArticleFigure(result, validationText, {
    title: params.article.titleJa,
    summary: params.article.summaryJa,
    sourceName: params.article.sourceName,
    numberSource: validationText,
  });
}

export async function generateDigestMapWithGemini(params: {
  apiKey: string;
  articles: DigestMapArticleRef[];
  fetcher?: typeof fetch;
  timeoutMs?: number;
}): Promise<DigestMap> {
  if (params.articles.length === 0) {
    return buildFallbackDigestMap(params.articles);
  }

  const list = params.articles
    .map(
      (a) =>
        `- id: ${a.id}\n  title: ${a.title}\n  summary: ${(a.summary ?? "").slice(0, 180)}`,
    )
    .join("\n");

  const prompt = `あなたは日本語の技術誌の編集者です。以下の「保存済み未読記事」を「今日の地図」用に整理してください。

# 記事リスト
${list}

# 役割
1. groups: 記事を2〜4個のテーマ別グループに分ける。name は20文字以内の簡潔な日本語。tone は意味に応じて teal（技術・基盤）/coral（信頼性・注意・対立）/gray（読み物・その他）から選ぶ。各記事IDを必ず1つのグループに入れる。
2. relations: 記事どうしの関係を最大4件。kind は followup（続報）/ conflict（対立）/ related（関連）。description は60文字以内で、番号ではなく内容の関係を説明する。fromArticleId と toArticleId は上のリストにあるIDのみを使う。関係がなければ空配列にする。

# 制約
- 存在しないIDを書かない。
- 無理にグループや関係を作らない（関連が薄ければ relations は空でよい）。
- 絵文字は使わない。`;

  const result = await callGeminiJson<unknown>({
    model: GEMINI_MODELS.SUMMARY,
    apiKey: params.apiKey,
    prompt,
    temperature: 0.15,
    timeoutMs: params.timeoutMs ?? 30_000,
    fetcher: params.fetcher,
    schema: z.unknown(),
    responseSchema: digestMapResponseSchema as unknown as Record<
      string,
      unknown
    >,
  });

  return sanitizeDigestMap(result, params.articles);
}

function formatDigestTitle(date: Date): string {
  const { month, day } = getJstParts(date);
  return `${month}月${day}日のまとめ`;
}

function buildDigestId(date: Date): string {
  const { year, month, day } = getJstParts(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const GENERATION_FALLBACK_REASON =
  "図の型判定を確定できなかったため、無理に図解せず引用と要点で表示しています。";

export async function runDigestGeneration(params: {
  geminiApiKey?: string;
  generatedBy: "cron" | "manual";
  fetcher?: typeof fetch;
  now?: Date;
  timeBudgetMs?: number;
}): Promise<DigestGenerateResultDto> {
  await ensureSeeded();

  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const dateKey = buildDigestId(now);
  const title = formatDigestTitle(now);
  const deadlineAt =
    params.timeBudgetMs && params.timeBudgetMs > 0
      ? Date.now() + params.timeBudgetMs
      : null;

  const existingDigestRows = await db
    .select({ id: schema.digests.id })
    .from(schema.digests)
    .where(eq(schema.digests.id, dateKey))
    .limit(1);
  const existingItems = existingDigestRows[0]
    ? await db
        .select({
          articleId: schema.digestItems.articleId,
          checkedAt: schema.digestItems.checkedAt,
        })
        .from(schema.digestItems)
        .where(eq(schema.digestItems.digestId, dateKey))
    : [];
  const existingItemIds = existingItems.map((row) => row.articleId);
  const existingCheckedAtByArticleId = new Map(
    existingItems.map((row) => [row.articleId, row.checkedAt]),
  );

  // Same-day regeneration keeps today's issue cohort (even if already checked)
  // and adds any newly saved unread articles.
  const cohortCondition =
    existingItemIds.length > 0
      ? and(
          eq(schema.articles.status, "saved"),
          or(
            eq(schema.articles.isRead, 0),
            inArray(schema.articles.id, existingItemIds),
          ),
        )
      : and(
          eq(schema.articles.status, "saved"),
          eq(schema.articles.isRead, 0),
        );

  const rows = await db
    .select()
    .from(schema.articles)
    .where(cohortCondition)
    .orderBy(desc(schema.articles.decidedAt), desc(schema.articles.collectedAt))
    .limit(MAX_DIGEST_ARTICLES);

  const apiKey = params.geminiApiKey?.trim() || "";
  if (rows.length > 0 && !apiKey) {
    throw new GeminiNotConfiguredError();
  }

  const articleRefs: DigestMapArticleRef[] = rows.map((row) => ({
    id: row.id,
    title: row.titleJa,
    summary: row.summaryJa,
  }));

  let map: DigestMap = buildFallbackDigestMap(articleRefs);
  const figures = new Array<DigestArticleFigure | null>(rows.length).fill(null);

  if (rows.length > 0) {
    const mapBudget = planGeminiCallBudget({
      deadlineAt,
      defaultTimeoutMs: 30_000,
    });
    const mapPromise = mapBudget.allowed
      ? generateDigestMapWithGemini({
          apiKey,
          articles: articleRefs,
          fetcher: params.fetcher,
          timeoutMs: mapBudget.timeoutMs,
        }).catch(() => buildFallbackDigestMap(articleRefs))
      : Promise.resolve(buildFallbackDigestMap(articleRefs));

    let nextIndex = 0;
    const workerCount = Math.min(3, rows.length);
    const runWorker = async () => {
      while (true) {
        const idx = nextIndex++;
        if (idx >= rows.length) return;
        const row = rows[idx]!;
        const budget = planGeminiCallBudget({
          deadlineAt,
          defaultTimeoutMs: 45_000,
        });
        if (!budget.allowed) {
          figures[idx] = buildFallbackFigure(
            {
              title: row.titleJa,
              summary: row.summaryJa,
              sourceName: row.sourceName,
            },
            { reason: GENERATION_FALLBACK_REASON },
          );
          continue;
        }
        try {
          figures[idx] = await generateArticleFigureWithGemini({
            apiKey,
            article: {
              id: row.id,
              titleJa: row.titleJa,
              originalTitle: row.originalTitle,
              sourceName: row.sourceName,
              summaryJa: row.summaryJa,
              contentText: row.contentText,
              translatedHtml: row.translatedHtml,
              rssContentHtml: row.rssContentHtml,
              deepCoreJa: row.deepCoreJa,
            },
            fetcher: params.fetcher,
            timeoutMs: budget.timeoutMs,
          });
        } catch {
          figures[idx] = buildFallbackFigure(
            {
              title: row.titleJa,
              summary: row.summaryJa,
              sourceName: row.sourceName,
            },
            { reason: GENERATION_FALLBACK_REASON },
          );
        }
      }
    };

    await Promise.all(
      Array.from({ length: workerCount }, () => runWorker()),
    );
    map = await mapPromise;
  }

  const mapJson = JSON.stringify(map);
  const digestUpsert = db
    .insert(schema.digests)
    .values({
      id: dateKey,
      dateKey,
      title,
      mapJson,
      articleCount: rows.length,
      generatedBy: params.generatedBy,
      generatedAt: nowIso,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: schema.digests.id,
      set: {
        title,
        mapJson,
        articleCount: rows.length,
        generatedBy: params.generatedBy,
        generatedAt: nowIso,
        updatedAt: nowIso,
      },
    });

  // Same-day regeneration replaces today's items in one D1 batch so readers
  // never observe a partial digest.
  const deleteItems = db
    .delete(schema.digestItems)
    .where(eq(schema.digestItems.digestId, dateKey));

  const itemStatements = rows.map((row, idx) => {
    const figure = figures[idx] ?? buildFallbackFigure({
      title: row.titleJa,
      summary: row.summaryJa,
      sourceName: row.sourceName,
    });
    const isRead = row.isRead === 1;
    const checkedAt = resolveCheckedAt({
      isRead,
      existingCheckedAt: existingCheckedAtByArticleId.get(row.id),
      nowIso,
    });
    const values = {
      id: `${dateKey}_${row.id}`,
      digestId: dateKey,
      articleId: row.id,
      position: idx,
      titleJa: row.titleJa,
      sourceName: row.sourceName,
      url: row.url,
      summaryJa: row.summaryJa,
      tagsJson: row.tagsJson,
      publishedAt: row.publishedAt,
      articleTypeLabel: figure.articleTypeLabel,
      conclusion: figure.conclusion,
      summaryLinesJson: JSON.stringify(figure.summaryLines),
      diagramJson: JSON.stringify(figure.diagram),
      isRead: isRead ? 1 : 0,
      checkedAt,
      createdAt: nowIso,
    };
    return db
      .insert(schema.digestItems)
      .values(values)
      .onConflictDoUpdate({
        target: schema.digestItems.id,
        set: {
          digestId: values.digestId,
          articleId: values.articleId,
          position: values.position,
          titleJa: values.titleJa,
          sourceName: values.sourceName,
          url: values.url,
          summaryJa: values.summaryJa,
          tagsJson: values.tagsJson,
          publishedAt: values.publishedAt,
          articleTypeLabel: values.articleTypeLabel,
          conclusion: values.conclusion,
          summaryLinesJson: values.summaryLinesJson,
          diagramJson: values.diagramJson,
          isRead: values.isRead,
          checkedAt: values.checkedAt,
          createdAt: values.createdAt,
        },
      });
  });

  const batchStatements: BatchItem<"sqlite">[] = [
    digestUpsert,
    deleteItems,
    ...itemStatements,
  ];
  await db.batch(
    batchStatements as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]],
  );

  return {
    dateKey,
    articleCount: rows.length,
    generatedAt: nowIso,
    generatedBy: params.generatedBy,
  };
}
