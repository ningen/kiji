export const DIAGRAM_TYPES = [
  "compare",
  "bars",
  "causal",
  "flow",
  "before_after",
  "argument",
  "relations",
  "none",
] as const;

export type DiagramType = (typeof DIAGRAM_TYPES)[number];

export interface DigestBarDatum {
  label: string;
  value: number;
  unit?: string;
  quote: string;
  highlight?: boolean;
}

export interface DigestBarGroup {
  title?: string;
  unit?: string;
  items: DigestBarDatum[];
}

export interface DigestCompareRow {
  label: string;
  cells: string[];
  quote?: string;
  focus?: boolean;
}

export interface DigestCompareDiagram {
  type: "compare";
  label: string;
  unit?: string;
  columns: string[];
  rows: DigestCompareRow[];
  bars: DigestBarGroup[];
}

export interface DigestBarsDiagram {
  type: "bars";
  label: string;
  unit?: string;
  groups: DigestBarGroup[];
}

export type CausalRole = "origin" | "middle" | "impact";
export type TimelineTone = "neutral" | "warn" | "ok";

export interface DigestCausalDiagram {
  type: "causal";
  label: string;
  unit?: string;
  chain: Array<{ label: string; text: string; role: CausalRole }>;
  timeline: Array<{ time: string; text: string; tone: TimelineTone }>;
  quotes: string[];
}

export interface DigestFlowDiagram {
  type: "flow";
  label: string;
  unit?: string;
  steps: Array<{ title: string; sub?: string; key?: boolean }>;
}

export interface DigestBeforeAfterDiagram {
  type: "before_after";
  label: string;
  unit?: string;
  items: Array<{ topic: string; before: string; after: string }>;
  quotes: string[];
}

export interface DigestArgumentDiagram {
  type: "argument";
  label: string;
  unit?: string;
  claim: string;
  evidence: string[];
  counterpoints: string[];
  verdict: string;
  quotes: string[];
}

export interface DigestRelationsDiagram {
  type: "relations";
  label: string;
  unit?: string;
  items: Array<{
    from: string;
    relation: string;
    to: string;
    note?: string;
    tone: "teal" | "coral";
  }>;
  quotes: string[];
}

export interface DigestNoneDiagram {
  type: "none";
  label?: string;
  reason: string;
  quote: string;
  points: string[];
}

export type DigestDiagram =
  | DigestCompareDiagram
  | DigestBarsDiagram
  | DigestCausalDiagram
  | DigestFlowDiagram
  | DigestBeforeAfterDiagram
  | DigestArgumentDiagram
  | DigestRelationsDiagram
  | DigestNoneDiagram;

export interface DigestArticleFigure {
  articleTypeLabel: string;
  confidence: number;
  conclusion: string;
  summaryLines: string[];
  diagram: DigestDiagram;
}

export type MapGroupTone = "teal" | "coral" | "gray";
export type MapRelationKind = "followup" | "conflict" | "related";

export interface DigestMapGroup {
  name: string;
  tone: MapGroupTone;
  articleIds: string[];
}

export interface DigestMapRelation {
  kind: MapRelationKind;
  fromArticleId: string;
  toArticleId: string;
  description: string;
}

export interface DigestMap {
  groups: DigestMapGroup[];
  relations: DigestMapRelation[];
}

export interface DigestItemDto {
  articleId: string;
  position: number;
  titleJa: string;
  sourceName: string;
  url: string;
  summaryJa: string;
  tags: string[];
  publishedAt: string | null;
  articleTypeLabel: string;
  conclusion: string;
  summaryLines: string[];
  diagram: DigestDiagram;
  isRead: boolean;
}

export interface DigestDto {
  id: string;
  dateKey: string;
  title: string;
  generatedBy: "cron" | "manual";
  generatedAt: string;
  updatedAt: string;
  articleCount: number;
  checkedCount: number;
  map: DigestMap;
  items: DigestItemDto[];
}

export interface DigestResponseDto {
  digest: DigestDto | null;
  todayKey: string;
  savedUnreadCount: number;
}

export interface DigestGenerateResultDto {
  dateKey: string;
  articleCount: number;
  generatedAt: string;
  generatedBy: "cron" | "manual";
}
