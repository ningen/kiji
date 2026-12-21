import { z } from "zod";
import {
  DIAGRAM_TYPES,
  type CausalRole,
  type DiagramType,
  type DigestArticleFigure,
  type DigestBarDatum,
  type DigestBarGroup,
  type DigestDiagram,
  type DigestMap,
  type DigestMapGroup,
  type DigestMapRelation,
  type DigestNoneDiagram,
  type MapGroupTone,
  type MapRelationKind,
  type TimelineTone,
} from "../../shared/digest";

export const MAX_DIAGRAM_NODES = 6;
export const MAX_BAR_GROUPS = 2;
export const MAX_TABLE_ROWS = 5;
export const MAX_TABLE_COLUMNS = 3;
export const MAX_TIMELINE_POINTS = 7;
export const MAX_LABEL_CHARS = 24;
export const MAX_TEXT_CHARS = 48;
export const MAX_EVIDENCE_CHARS = 24;
export const MAX_QUOTE_CHARS = 220;
export const MAX_CONCLUSION_CHARS = 100;
export const MAX_SUMMARY_LINES = 3;
export const MAX_SUMMARY_LINE_CHARS = 90;
export const MAX_ARTICLE_TYPE_CHARS = 20;
export const MAX_REASON_CHARS = 240;
export const MAX_RELATION_NOTE_CHARS = 60;
export const MIN_CONFIDENCE = 0.55;

export const DEFAULT_NONE_REASON =
  "比較・因果・手順などの定型構造が本文から明確に読み取れないため、無理に図解せず引用と要点で表示しています。";

const VERIFICATION_NONE_REASON =
  "本文から図の要素を十分に確認できなかったため、無理に図解せず引用と要点で表示しています。";

const LOW_CONFIDENCE_NONE_REASON =
  "型判定の確信度が低いため、無理に図解せず引用と要点で表示しています。";

const rawBarDatumSchema = z.object({
  label: z.string().nullish(),
  value: z.number().nullish(),
  unit: z.string().nullish(),
  quote: z.string().nullish(),
  highlight: z.boolean().nullish(),
});

const rawBarGroupSchema = z.object({
  title: z.string().nullish(),
  unit: z.string().nullish(),
  items: z.array(rawBarDatumSchema).nullish(),
});

const rawCompareSchema = z.object({
  columns: z.array(z.string()).nullish(),
  rows: z
    .array(
      z.object({
        label: z.string().nullish(),
        cells: z.array(z.string()).nullish(),
        quote: z.string().nullish(),
        focus: z.boolean().nullish(),
      }),
    )
    .nullish(),
  bars: z.array(rawBarGroupSchema).nullish(),
});

const rawBarsSchema = z.object({
  groups: z.array(rawBarGroupSchema).nullish(),
});

const rawCausalSchema = z.object({
  chain: z
    .array(
      z.object({
        label: z.string().nullish(),
        text: z.string().nullish(),
        role: z.string().nullish(),
      }),
    )
    .nullish(),
  timeline: z
    .array(
      z.object({
        time: z.string().nullish(),
        text: z.string().nullish(),
        tone: z.string().nullish(),
      }),
    )
    .nullish(),
  quotes: z.array(z.string()).nullish(),
});

const rawFlowSchema = z.object({
  steps: z
    .array(
      z.object({
        title: z.string().nullish(),
        sub: z.string().nullish(),
        key: z.boolean().nullish(),
      }),
    )
    .nullish(),
});

const rawBeforeAfterSchema = z.object({
  items: z
    .array(
      z.object({
        topic: z.string().nullish(),
        before: z.string().nullish(),
        after: z.string().nullish(),
      }),
    )
    .nullish(),
  quotes: z.array(z.string()).nullish(),
});

const rawArgumentSchema = z.object({
  claim: z.string().nullish(),
  evidence: z.array(z.string()).nullish(),
  counterpoints: z.array(z.string()).nullish(),
  verdict: z.string().nullish(),
  quotes: z.array(z.string()).nullish(),
});

const rawRelationsSchema = z.object({
  items: z
    .array(
      z.object({
        from: z.string().nullish(),
        relation: z.string().nullish(),
        to: z.string().nullish(),
        note: z.string().nullish(),
        tone: z.string().nullish(),
      }),
    )
    .nullish(),
  quotes: z.array(z.string()).nullish(),
});

const rawNoneSchema = z.object({
  reason: z.string().nullish(),
  quote: z.string().nullish(),
  points: z.array(z.string()).nullish(),
});

const rawArticleFigureSchema = z.object({
  articleType: z.string().nullish(),
  type: z.string().nullish(),
  confidence: z.number().nullish(),
  label: z.string().nullish(),
  unit: z.string().nullish(),
  conclusion: z.string().nullish(),
  summaryLines: z.array(z.string()).nullish(),
  compare: rawCompareSchema.nullish(),
  bars: rawBarsSchema.nullish(),
  causal: rawCausalSchema.nullish(),
  flow: rawFlowSchema.nullish(),
  before_after: rawBeforeAfterSchema.nullish(),
  argument: rawArgumentSchema.nullish(),
  relations: rawRelationsSchema.nullish(),
  none: rawNoneSchema.nullish(),
});

const rawMapSchema = z.object({
  groups: z
    .array(
      z.object({
        name: z.string().nullish(),
        tone: z.string().nullish(),
        articleIds: z.array(z.string()).nullish(),
      }),
    )
    .nullish(),
  relations: z
    .array(
      z.object({
        kind: z.string().nullish(),
        fromArticleId: z.string().nullish(),
        toArticleId: z.string().nullish(),
        description: z.string().nullish(),
      }),
    )
    .nullish(),
});

function cleanText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim();
}

function truncateText(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  if (maxChars <= 1) return value.slice(0, maxChars);
  return `${value.slice(0, maxChars - 1)}…`;
}

function cleanBounded(value: unknown, maxChars: number): string {
  return truncateText(cleanText(value), maxChars);
}

function cleanQuoteFull(value: unknown): string {
  return cleanText(value)
    .replace(/^[「『"“”']+/, "")
    .replace(/[」』"“”']+$/, "")
    .trim();
}

function toDisplayQuote(fullQuote: string): string {
  return truncateText(fullQuote, MAX_QUOTE_CHARS);
}

export function normalizeForMatch(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

function canonicalNumberToken(token: string): string {
  const cleaned = token.replace(/,/g, "").replace(/^0+(?=\d)/, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? String(num) : cleaned;
}

export function extractNumberTokens(value: string): string[] {
  const normalized = value.normalize("NFKC");
  const matches = normalized.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  return matches
    .map((m) => canonicalNumberToken(m))
    .filter((m) => m.length > 0);
}

function numberTokenSet(value: string): Set<string> {
  return new Set(extractNumberTokens(value));
}

function numbersAllInSet(text: string, allowed: Set<string>): boolean {
  for (const token of extractNumberTokens(text)) {
    if (!allowed.has(token)) return false;
  }
  return true;
}

function numbersSubsetOfText(text: string, source: string): boolean {
  const sourceTokens = numberTokenSet(source);
  return numbersAllInSet(text, sourceTokens);
}

function isQuoteInBody(quote: string, bodyNorm: string): boolean {
  if (!quote) return false;
  const quoteNorm = normalizeForMatch(quote);
  if (quoteNorm.length < 4) return false;
  return bodyNorm.includes(quoteNorm);
}

function sanitizeQuotes(
  rawQuotes: string[] | null | undefined,
  bodyNorm: string,
): string[] {
  const out: string[] = [];
  const seen: string[] = [];
  for (const raw of rawQuotes ?? []) {
    const fullQuote = cleanQuoteFull(raw);
    if (!isQuoteInBody(fullQuote, bodyNorm)) continue;
    const normalized = normalizeForMatch(fullQuote);
    if (seen.includes(normalized)) continue;
    seen.push(normalized);
    out.push(toDisplayQuote(fullQuote));
    if (out.length >= 2) break;
  }
  return out;
}

function sanitizeBarGroups(params: {
  rawGroups: Array<z.infer<typeof rawBarGroupSchema>> | null | undefined;
  bodyNorm: string;
  bodyNums: Set<string>;
}): DigestBarGroup[] {
  const groups: DigestBarGroup[] = [];
  for (const rawGroup of params.rawGroups ?? []) {
    const items: DigestBarDatum[] = [];
    for (const rawItem of (rawGroup.items ?? []).slice(0, 12)) {
      const label = cleanBounded(rawItem.label, MAX_LABEL_CHARS);
      if (!label) continue;
      const value = rawItem.value;
      if (typeof value !== "number" || !Number.isFinite(value)) continue;

      const fullQuote = cleanQuoteFull(rawItem.quote);
      if (!isQuoteInBody(fullQuote, params.bodyNorm)) continue;

      const valueToken = canonicalNumberToken(String(value));
      const quoteTokens = numberTokenSet(fullQuote);
      if (!quoteTokens.has(valueToken)) continue;
      if (!params.bodyNums.has(valueToken)) continue;

      const unit = cleanBounded(rawItem.unit, 12);
      items.push({
        label,
        value,
        ...(unit ? { unit } : {}),
        quote: toDisplayQuote(fullQuote),
        highlight: rawItem.highlight === true,
      });
      if (items.length >= MAX_DIAGRAM_NODES) break;
    }

    if (items.length === 0) continue;

    // Only keep one highlighted datum per group so the accent stays meaningful.
    let highlighted = false;
    for (const item of items) {
      if (item.highlight) {
        if (highlighted) item.highlight = false;
        highlighted = true;
      }
    }

    const title = cleanBounded(rawGroup.title, MAX_LABEL_CHARS);
    const unit = cleanBounded(rawGroup.unit, 12);
    groups.push({
      ...(title ? { title } : {}),
      ...(unit ? { unit } : {}),
      items,
    });
    if (groups.length >= MAX_BAR_GROUPS) break;
  }
  return groups;
}

function sanitizeNoneDiagram(params: {
  raw: z.infer<typeof rawNoneSchema> | null | undefined;
  bodyNorm: string;
  fallback: FigureFallbackContext;
  reasonOverride?: string;
}): DigestNoneDiagram {
  const { raw, bodyNorm, fallback } = params;
  let reason = cleanBounded(raw?.reason, MAX_REASON_CHARS);
  if (!reason || /失敗|エラー|error|fail/i.test(reason)) {
    reason = params.reasonOverride ?? DEFAULT_NONE_REASON;
  }
  if (reason.includes("図解失敗")) {
    reason = DEFAULT_NONE_REASON;
  }

  const fullQuote = cleanQuoteFull(raw?.quote);
  const quote = isQuoteInBody(fullQuote, bodyNorm)
    ? toDisplayQuote(fullQuote)
    : fallbackQuoteFromSummary(fallback);

  const points: string[] = [];
  for (const rawPoint of raw?.points ?? []) {
    const point = cleanBounded(rawPoint, MAX_TEXT_CHARS);
    if (!point) continue;
    if (!numbersSubsetOfText(point, fallback.numberSource ?? fallback.summary)) {
      continue;
    }
    points.push(point);
    if (points.length >= 3) break;
  }

  const fallbackPoints =
    points.length > 0 ? points : fallbackPointsFromSummary(fallback);

  return {
    type: "none",
    reason,
    quote,
    points: fallbackPoints,
  };
}

export interface FigureFallbackContext {
  title: string;
  summary: string;
  sourceName?: string;
  numberSource?: string;
  reason?: string;
  articleTypeLabel?: string;
  conclusion?: string;
  summaryLines?: string[];
}

function splitSummary(summary: string): string[] {
  const text = cleanText(summary);
  if (!text) return [];
  const pieces = text
    .split(/(?<=[。！？!?])|\n+/)
    .map((s) => cleanText(s))
    .filter(Boolean);
  return pieces.length > 0 ? pieces : [text];
}

function fallbackQuoteFromSummary(fallback: FigureFallbackContext): string {
  const first = splitSummary(fallback.summary)[0] ?? fallback.title;
  return truncateText(cleanText(first), MAX_QUOTE_CHARS);
}

function fallbackPointsFromSummary(fallback: FigureFallbackContext): string[] {
  const pieces = splitSummary(fallback.summary);
  const source = pieces.length > 0 ? pieces : [fallback.title];
  return source
    .slice(0, 3)
    .map((p) => truncateText(p, MAX_TEXT_CHARS))
    .filter(Boolean);
}

function deriveConclusion(fallback: FigureFallbackContext): string {
  if (fallback.conclusion) {
    return truncateText(cleanText(fallback.conclusion), MAX_CONCLUSION_CHARS);
  }
  const first =
    splitSummary(fallback.summary)[0] ?? cleanText(fallback.title) ?? "要点を確認";
  return truncateText(first, MAX_CONCLUSION_CHARS);
}

function sanitizeSummaryLines(
  rawLines: string[] | null | undefined,
  fallback: FigureFallbackContext,
): string[] {
  const out: string[] = [];
  for (const line of rawLines ?? []) {
    const cleaned = cleanBounded(line, MAX_SUMMARY_LINE_CHARS);
    if (!cleaned) continue;
    out.push(cleaned);
    if (out.length >= MAX_SUMMARY_LINES) break;
  }
  if (out.length > 0) return out;
  if (fallback.summaryLines && fallback.summaryLines.length > 0) {
    return fallback.summaryLines
      .map((line) => cleanBounded(line, MAX_SUMMARY_LINE_CHARS))
      .filter(Boolean)
      .slice(0, MAX_SUMMARY_LINES);
  }
  return fallbackPointsFromSummary(fallback)
    .map((line) => truncateText(line, MAX_SUMMARY_LINE_CHARS))
    .slice(0, MAX_SUMMARY_LINES);
}

function makeNoneFigure(params: {
  articleTypeLabel: string;
  confidence: number;
  conclusion: string;
  summaryLines: string[];
  none: DigestNoneDiagram;
}): DigestArticleFigure {
  return {
    articleTypeLabel: params.articleTypeLabel,
    confidence: params.confidence,
    conclusion: params.conclusion,
    summaryLines: params.summaryLines,
    diagram: params.none,
  };
}

export function buildFallbackFigure(
  fallback: FigureFallbackContext,
  options?: { reason?: string; articleTypeLabel?: string; confidence?: number },
): DigestArticleFigure {
  const articleTypeLabel =
    cleanBounded(options?.articleTypeLabel ?? fallback.articleTypeLabel, MAX_ARTICLE_TYPE_CHARS) ||
    "読み物";
  const none = sanitizeNoneDiagram({
    raw: undefined,
    bodyNorm: normalizeForMatch(fallback.numberSource ?? fallback.summary),
    fallback,
    reasonOverride: options?.reason ?? fallback.reason ?? DEFAULT_NONE_REASON,
  });
  return makeNoneFigure({
    articleTypeLabel,
    confidence: options?.confidence ?? 0,
    conclusion: deriveConclusion(fallback),
    summaryLines: sanitizeSummaryLines(undefined, fallback),
    none,
  });
}

export function sanitizeArticleFigure(
  raw: unknown,
  articleBody: string,
  fallback: FigureFallbackContext,
): DigestArticleFigure {
  const bodyNorm = normalizeForMatch(articleBody);
  const bodyNums = numberTokenSet(articleBody);
  const numberSource = fallback.numberSource ?? articleBody;
  const fallbackWithSource: FigureFallbackContext = {
    ...fallback,
    numberSource,
  };

  const parsed = rawArticleFigureSchema.safeParse(raw);
  if (!parsed.success) {
    return buildFallbackFigure(fallbackWithSource, {
      reason: VERIFICATION_NONE_REASON,
    });
  }
  const data = parsed.data;

  const articleTypeLabel =
    cleanBounded(data.articleType, MAX_ARTICLE_TYPE_CHARS) ||
    fallback.articleTypeLabel ||
    "読み物";
  const confidence =
    typeof data.confidence === "number" && Number.isFinite(data.confidence)
      ? Math.max(0, Math.min(1, data.confidence))
      : 0;
  const conclusion =
    cleanBounded(data.conclusion, MAX_CONCLUSION_CHARS) ||
    deriveConclusion(fallbackWithSource);
  const summaryLines = sanitizeSummaryLines(data.summaryLines, fallbackWithSource);

  const rawType = cleanText(data.type);
  const validType = (DIAGRAM_TYPES as readonly string[]).includes(rawType)
    ? (rawType as DiagramType)
    : null;

  if (!validType) {
    return makeNoneFigure({
      articleTypeLabel,
      confidence,
      conclusion,
      summaryLines,
      none: sanitizeNoneDiagram({
        raw: data.none,
        bodyNorm,
        fallback: fallbackWithSource,
        reasonOverride: VERIFICATION_NONE_REASON,
      }),
    });
  }

  if (validType === "none") {
    return makeNoneFigure({
      articleTypeLabel,
      confidence,
      conclusion,
      summaryLines,
      none: sanitizeNoneDiagram({
        raw: data.none,
        bodyNorm,
        fallback: fallbackWithSource,
        reasonOverride: DEFAULT_NONE_REASON,
      }),
    });
  }

  if (confidence < MIN_CONFIDENCE) {
    return makeNoneFigure({
      articleTypeLabel,
      confidence,
      conclusion,
      summaryLines,
      none: sanitizeNoneDiagram({
        raw: data.none,
        bodyNorm,
        fallback: fallbackWithSource,
        reasonOverride: LOW_CONFIDENCE_NONE_REASON,
      }),
    });
  }

  const label =
    cleanBounded(data.label, MAX_LABEL_CHARS) ||
    cleanBounded(fallback.title, MAX_LABEL_CHARS) ||
    "図解";
  const unit = cleanBounded(data.unit, 16);

  let diagram: DigestDiagram | null = null;

  switch (validType) {
    case "compare":
      diagram = buildCompareDiagram({
        raw: data.compare,
        label,
        unit,
        bodyNorm,
        bodyNums,
      });
      break;
    case "bars":
      diagram = buildBarsDiagram({
        raw: data.bars,
        label,
        unit,
        bodyNorm,
        bodyNums,
      });
      break;
    case "causal":
      diagram = buildCausalDiagram({
        raw: data.causal,
        label,
        unit,
        bodyNorm,
        bodyNums,
      });
      break;
    case "flow":
      diagram = buildFlowDiagram({
        raw: data.flow,
        label,
        unit,
        bodyNorm,
        bodyNums,
      });
      break;
    case "before_after":
      diagram = buildBeforeAfterDiagram({
        raw: data.before_after,
        label,
        unit,
        bodyNorm,
        bodyNums,
      });
      break;
    case "argument":
      diagram = buildArgumentDiagram({
        raw: data.argument,
        label,
        unit,
        bodyNorm,
        bodyNums,
      });
      break;
    case "relations":
      diagram = buildRelationsDiagram({
        raw: data.relations,
        label,
        unit,
        bodyNorm,
        bodyNums,
      });
      break;
    default:
      diagram = null;
  }

  if (!diagram) {
    return makeNoneFigure({
      articleTypeLabel,
      confidence,
      conclusion,
      summaryLines,
      none: sanitizeNoneDiagram({
        raw: data.none,
        bodyNorm,
        fallback: fallbackWithSource,
        reasonOverride: VERIFICATION_NONE_REASON,
      }),
    });
  }

  return {
    articleTypeLabel,
    confidence,
    conclusion,
    summaryLines,
    diagram,
  };
}

function buildCompareDiagram(params: {
  raw: z.infer<typeof rawCompareSchema> | null | undefined;
  label: string;
  unit: string;
  bodyNorm: string;
  bodyNums: Set<string>;
}): DigestDiagram | null {
  const raw = params.raw;
  if (!raw) return null;

  // The row-label column counts toward the 3-column table limit.
  const maxMetricColumns = Math.max(1, MAX_TABLE_COLUMNS - 1);
  const columns = (raw.columns ?? [])
    .map((c) => cleanBounded(c, MAX_LABEL_CHARS))
    .filter(Boolean)
    .slice(0, maxMetricColumns);

  const rows: Array<{
    label: string;
    cells: string[];
    quote?: string;
    focus?: boolean;
  }> = [];

  if (columns.length > 0) {
    for (const rawRow of (raw.rows ?? []).slice(0, MAX_TABLE_ROWS * 2)) {
      const rowLabel = cleanBounded(rawRow.label, MAX_LABEL_CHARS);
      if (!rowLabel) continue;

      const cells = (rawRow.cells ?? [])
        .slice(0, columns.length)
        .map((cell) => cleanBounded(cell, MAX_TEXT_CHARS));
      while (cells.length < columns.length) cells.push("");

      if (!numbersAllInSet(rowLabel, params.bodyNums)) continue;
      const cellsText = cells.join(" ");
      if (!numbersAllInSet(cellsText, params.bodyNums)) continue;

      const fullQuote = cleanQuoteFull(rawRow.quote);
      const hasNumbers = extractNumberTokens(cellsText).length > 0;
      if (hasNumbers) {
        if (!isQuoteInBody(fullQuote, params.bodyNorm)) continue;
        if (!numbersSubsetOfText(cellsText, fullQuote)) continue;
      }

      const validQuote =
        fullQuote && isQuoteInBody(fullQuote, params.bodyNorm)
          ? toDisplayQuote(fullQuote)
          : undefined;
      rows.push({
        label: rowLabel,
        cells,
        ...(validQuote ? { quote: validQuote } : {}),
        focus: rawRow.focus === true,
      });
      if (rows.length >= MAX_TABLE_ROWS) break;
    }
  }

  const bars = sanitizeBarGroups({
    rawGroups: raw.bars,
    bodyNorm: params.bodyNorm,
    bodyNums: params.bodyNums,
  });

  if (rows.length === 0 && bars.length === 0) return null;
  if (rows.length === 0) {
    return {
      type: "bars",
      label: params.label,
      ...(params.unit ? { unit: params.unit } : {}),
      groups: bars,
    };
  }

  return {
    type: "compare",
    label: params.label,
    ...(params.unit ? { unit: params.unit } : {}),
    columns,
    rows,
    bars,
  };
}

function buildBarsDiagram(params: {
  raw: z.infer<typeof rawBarsSchema> | null | undefined;
  label: string;
  unit: string;
  bodyNorm: string;
  bodyNums: Set<string>;
}): DigestDiagram | null {
  const groups = sanitizeBarGroups({
    rawGroups: params.raw?.groups,
    bodyNorm: params.bodyNorm,
    bodyNums: params.bodyNums,
  });
  if (groups.length === 0) return null;
  return {
    type: "bars",
    label: params.label,
    ...(params.unit ? { unit: params.unit } : {}),
    groups,
  };
}

function buildCausalDiagram(params: {
  raw: z.infer<typeof rawCausalSchema> | null | undefined;
  label: string;
  unit: string;
  bodyNorm: string;
  bodyNums: Set<string>;
}): DigestDiagram | null {
  const raw = params.raw;
  if (!raw) return null;

  const chain: Array<{ label: string; text: string; role: CausalRole }> = [];
  for (const node of (raw.chain ?? []).slice(0, MAX_DIAGRAM_NODES * 2)) {
    const text = cleanBounded(node.text, MAX_TEXT_CHARS);
    if (!text) continue;
    if (!numbersAllInSet(text, params.bodyNums)) continue;
    const roleRaw = cleanText(node.role);
    const role: CausalRole =
      roleRaw === "origin" || roleRaw === "impact" ? roleRaw : "middle";
    const nodeLabel =
      cleanBounded(node.label, 12) ||
      (role === "origin" ? "起点" : role === "impact" ? "結果" : "連鎖");
    if (!numbersAllInSet(nodeLabel, params.bodyNums)) continue;
    chain.push({
      label: nodeLabel,
      text,
      role: chain.length === 0 && role !== "impact" ? "origin" : role,
    });
    if (chain.length >= MAX_DIAGRAM_NODES) break;
  }

  const timeline: Array<{ time: string; text: string; tone: TimelineTone }> = [];
  for (const point of (raw.timeline ?? []).slice(0, MAX_TIMELINE_POINTS * 2)) {
    const time = cleanBounded(point.time, 12);
    const text = cleanBounded(point.text, MAX_TEXT_CHARS);
    if (!time || !text) continue;
    if (!numbersAllInSet(time, params.bodyNums)) continue;
    if (!numbersAllInSet(text, params.bodyNums)) continue;
    const toneRaw = cleanText(point.tone);
    const tone: TimelineTone =
      toneRaw === "warn" || toneRaw === "ok" ? toneRaw : "neutral";
    timeline.push({ time, text, tone });
    if (timeline.length >= MAX_TIMELINE_POINTS) break;
  }

  if (chain.length === 0 && timeline.length === 0) return null;

  return {
    type: "causal",
    label: params.label,
    ...(params.unit ? { unit: params.unit } : {}),
    chain,
    timeline,
    quotes: sanitizeQuotes(raw.quotes, params.bodyNorm),
  };
}

function buildFlowDiagram(params: {
  raw: z.infer<typeof rawFlowSchema> | null | undefined;
  label: string;
  unit: string;
  bodyNorm: string;
  bodyNums: Set<string>;
}): DigestDiagram | null {
  const steps: Array<{ title: string; sub?: string; key?: boolean }> = [];
  for (const step of (params.raw?.steps ?? []).slice(0, MAX_DIAGRAM_NODES * 2)) {
    const title = cleanBounded(step.title, MAX_TEXT_CHARS);
    if (!title) continue;
    if (!numbersAllInSet(title, params.bodyNums)) continue;
    const sub = cleanBounded(step.sub, MAX_TEXT_CHARS);
    if (sub && !numbersAllInSet(sub, params.bodyNums)) continue;
    steps.push({
      title,
      ...(sub ? { sub } : {}),
      key: step.key === true,
    });
    if (steps.length >= MAX_DIAGRAM_NODES) break;
  }
  if (steps.length < 2) return null;
  return {
    type: "flow",
    label: params.label,
    ...(params.unit ? { unit: params.unit } : {}),
    steps,
  };
}

function buildBeforeAfterDiagram(params: {
  raw: z.infer<typeof rawBeforeAfterSchema> | null | undefined;
  label: string;
  unit: string;
  bodyNorm: string;
  bodyNums: Set<string>;
}): DigestDiagram | null {
  const raw = params.raw;
  if (!raw) return null;
  const items: Array<{ topic: string; before: string; after: string }> = [];
  for (const rawItem of (raw.items ?? []).slice(0, 10)) {
    const before = cleanBounded(rawItem.before, MAX_TEXT_CHARS);
    const after = cleanBounded(rawItem.after, MAX_TEXT_CHARS);
    if (!before || !after) continue;
    const topic =
      cleanBounded(rawItem.topic, MAX_LABEL_CHARS) || `変更点${items.length + 1}`;
    const combined = `${topic} ${before} ${after}`;
    if (!numbersAllInSet(combined, params.bodyNums)) continue;
    items.push({ topic, before, after });
    if (items.length >= 5) break;
  }
  if (items.length === 0) return null;
  return {
    type: "before_after",
    label: params.label,
    ...(params.unit ? { unit: params.unit } : {}),
    items,
    quotes: sanitizeQuotes(raw.quotes, params.bodyNorm),
  };
}

function buildArgumentDiagram(params: {
  raw: z.infer<typeof rawArgumentSchema> | null | undefined;
  label: string;
  unit: string;
  bodyNorm: string;
  bodyNums: Set<string>;
}): DigestDiagram | null {
  const raw = params.raw;
  if (!raw) return null;
  const claim = cleanBounded(raw.claim, MAX_CONCLUSION_CHARS);
  const verdict = cleanBounded(raw.verdict, MAX_CONCLUSION_CHARS);
  if (!claim || !verdict) return null;
  if (!numbersAllInSet(claim, params.bodyNums)) return null;
  if (!numbersAllInSet(verdict, params.bodyNums)) return null;

  const sanitizeList = (items: string[] | null | undefined): string[] => {
    const out: string[] = [];
    for (const rawItem of items ?? []) {
      const item = cleanBounded(rawItem, MAX_EVIDENCE_CHARS);
      if (!item) continue;
      if (!numbersAllInSet(item, params.bodyNums)) continue;
      out.push(item);
      if (out.length >= 3) break;
    }
    return out;
  };

  const evidence = sanitizeList(raw.evidence);
  const counterpoints = sanitizeList(raw.counterpoints);
  if (evidence.length === 0 && counterpoints.length === 0) return null;

  return {
    type: "argument",
    label: params.label,
    ...(params.unit ? { unit: params.unit } : {}),
    claim,
    evidence,
    counterpoints,
    verdict,
    quotes: sanitizeQuotes(raw.quotes, params.bodyNorm),
  };
}

function buildRelationsDiagram(params: {
  raw: z.infer<typeof rawRelationsSchema> | null | undefined;
  label: string;
  unit: string;
  bodyNorm: string;
  bodyNums: Set<string>;
}): DigestDiagram | null {
  const raw = params.raw;
  if (!raw) return null;
  const items: Array<{
    from: string;
    relation: string;
    to: string;
    note?: string;
    tone: "teal" | "coral";
  }> = [];
  for (const rawItem of (raw.items ?? []).slice(0, 10)) {
    const from = cleanBounded(rawItem.from, MAX_LABEL_CHARS);
    const relation = cleanBounded(rawItem.relation, MAX_LABEL_CHARS);
    const to = cleanBounded(rawItem.to, MAX_LABEL_CHARS);
    if (!from || !relation || !to) continue;
    const note = cleanBounded(rawItem.note, MAX_RELATION_NOTE_CHARS);
    const combined = `${from} ${relation} ${to} ${note}`;
    if (!numbersAllInSet(combined, params.bodyNums)) continue;
    items.push({
      from,
      relation,
      to,
      ...(note ? { note } : {}),
      tone: cleanText(rawItem.tone) === "coral" ? "coral" : "teal",
    });
    if (items.length >= MAX_DIAGRAM_NODES) break;
  }
  if (items.length === 0) return null;
  return {
    type: "relations",
    label: params.label,
    ...(params.unit ? { unit: params.unit } : {}),
    items,
    quotes: sanitizeQuotes(raw.quotes, params.bodyNorm),
  };
}

const storedBarDatumSchema = z.object({
  label: z.string(),
  value: z.number(),
  unit: z.string().optional(),
  quote: z.string(),
  highlight: z.boolean().optional(),
});

const storedBarGroupSchema = z.object({
  title: z.string().optional(),
  unit: z.string().optional(),
  items: z.array(storedBarDatumSchema),
});

const storedCompareDiagramSchema = z.object({
  type: z.literal("compare"),
  label: z.string(),
  unit: z.string().optional(),
  columns: z.array(z.string()),
  rows: z.array(
    z.object({
      label: z.string(),
      cells: z.array(z.string()),
      quote: z.string().optional(),
      focus: z.boolean().optional(),
    }),
  ),
  bars: z.array(storedBarGroupSchema),
});

const storedBarsDiagramSchema = z.object({
  type: z.literal("bars"),
  label: z.string(),
  unit: z.string().optional(),
  groups: z.array(storedBarGroupSchema),
});

const storedCausalDiagramSchema = z.object({
  type: z.literal("causal"),
  label: z.string(),
  unit: z.string().optional(),
  chain: z.array(
    z.object({
      label: z.string(),
      text: z.string(),
      role: z.enum(["origin", "middle", "impact"]),
    }),
  ),
  timeline: z.array(
    z.object({
      time: z.string(),
      text: z.string(),
      tone: z.enum(["neutral", "warn", "ok"]),
    }),
  ),
  quotes: z.array(z.string()),
});

const storedFlowDiagramSchema = z.object({
  type: z.literal("flow"),
  label: z.string(),
  unit: z.string().optional(),
  steps: z.array(
    z.object({
      title: z.string(),
      sub: z.string().optional(),
      key: z.boolean().optional(),
    }),
  ),
});

const storedBeforeAfterDiagramSchema = z.object({
  type: z.literal("before_after"),
  label: z.string(),
  unit: z.string().optional(),
  items: z.array(
    z.object({
      topic: z.string(),
      before: z.string(),
      after: z.string(),
    }),
  ),
  quotes: z.array(z.string()),
});

const storedArgumentDiagramSchema = z.object({
  type: z.literal("argument"),
  label: z.string(),
  unit: z.string().optional(),
  claim: z.string(),
  evidence: z.array(z.string()),
  counterpoints: z.array(z.string()),
  verdict: z.string(),
  quotes: z.array(z.string()),
});

const storedRelationsDiagramSchema = z.object({
  type: z.literal("relations"),
  label: z.string(),
  unit: z.string().optional(),
  items: z.array(
    z.object({
      from: z.string(),
      relation: z.string(),
      to: z.string(),
      note: z.string().optional(),
      tone: z.enum(["teal", "coral"]),
    }),
  ),
  quotes: z.array(z.string()),
});

const storedNoneDiagramSchema = z.object({
  type: z.literal("none"),
  label: z.string().optional(),
  reason: z.string(),
  quote: z.string(),
  points: z.array(z.string()),
});

const storedDiagramSchema = z.discriminatedUnion("type", [
  storedCompareDiagramSchema,
  storedBarsDiagramSchema,
  storedCausalDiagramSchema,
  storedFlowDiagramSchema,
  storedBeforeAfterDiagramSchema,
  storedArgumentDiagramSchema,
  storedRelationsDiagramSchema,
  storedNoneDiagramSchema,
]);

export function validateStoredDiagram(raw: unknown): DigestDiagram | null {
  const parsed = storedDiagramSchema.safeParse(raw);
  return parsed.success ? (parsed.data as DigestDiagram) : null;
}

export function parseStoredDiagramJson(
  rawJson: string,
  fallback: { summaryJa: string; titleJa: string },
): DigestDiagram {
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    const validated = validateStoredDiagram(parsed);
    if (validated) return validated;
  } catch {
    // ignore malformed json
  }
  const quote =
    toDisplayQuote(cleanText(fallback.summaryJa)) || fallback.titleJa;
  return {
    type: "none",
    reason: DEFAULT_NONE_REASON,
    quote,
    points: [fallback.titleJa],
  };
}

export interface DigestMapArticleRef {
  id: string;
  title: string;
  summary?: string;
}

export function buildFallbackDigestMap(
  articles: DigestMapArticleRef[],
): DigestMap {
  if (articles.length === 0) {
    return { groups: [], relations: [] };
  }
  return {
    groups: [
      {
        name: "保存した記事",
        tone: "gray",
        articleIds: articles.map((a) => a.id),
      },
    ],
    relations: [],
  };
}

export function sanitizeDigestMap(
  raw: unknown,
  articles: DigestMapArticleRef[],
): DigestMap {
  const parsed = rawMapSchema.safeParse(raw);
  if (!parsed.success) return buildFallbackDigestMap(articles);

  const validIds = new Set(articles.map((a) => a.id));
  const used = new Set<string>();
  const groups: DigestMapGroup[] = [];

  const toneFor = (rawTone: string, index: number): MapGroupTone => {
    if (rawTone === "teal" || rawTone === "coral" || rawTone === "gray") {
      return rawTone;
    }
    if (index === 0) return "teal";
    if (index === 1) return "coral";
    return "gray";
  };

  for (const rawGroup of (parsed.data.groups ?? []).slice(0, 6)) {
    const name = cleanBounded(rawGroup.name, 20) || "テーマ";
    const ids: string[] = [];
    for (const id of rawGroup.articleIds ?? []) {
      if (!validIds.has(id) || used.has(id)) continue;
      used.add(id);
      ids.push(id);
    }
    if (ids.length === 0) continue;
    groups.push({
      name,
      tone: toneFor(cleanText(rawGroup.tone), groups.length),
      articleIds: ids,
    });
    if (groups.length >= 4) break;
  }

  const remaining = articles
    .map((a) => a.id)
    .filter((id) => !used.has(id));
  if (remaining.length > 0) {
    groups.push({
      name: "その他",
      tone: "gray",
      articleIds: remaining,
    });
  }

  if (groups.length === 0) {
    return buildFallbackDigestMap(articles);
  }

  const relations: DigestMapRelation[] = [];
  const seenRelations = new Set<string>();
  for (const rawRel of (parsed.data.relations ?? []).slice(0, 10)) {
    const kindRaw = cleanText(rawRel.kind);
    if (kindRaw !== "followup" && kindRaw !== "conflict" && kindRaw !== "related") {
      continue;
    }
    const kind = kindRaw as MapRelationKind;
    const fromArticleId = cleanText(rawRel.fromArticleId);
    const toArticleId = cleanText(rawRel.toArticleId);
    if (!validIds.has(fromArticleId) || !validIds.has(toArticleId)) continue;
    if (fromArticleId === toArticleId) continue;
    const description = cleanBounded(rawRel.description, MAX_RELATION_NOTE_CHARS);
    if (!description) continue;
    const key = `${kind}:${fromArticleId}:${toArticleId}`;
    if (seenRelations.has(key)) continue;
    seenRelations.add(key);
    relations.push({ kind, fromArticleId, toArticleId, description });
    if (relations.length >= 4) break;
  }

  return { groups, relations };
}
