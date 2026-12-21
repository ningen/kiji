import { describe, expect, it } from "vitest";
import {
  MAX_BAR_GROUPS,
  MAX_DIAGRAM_NODES,
  MAX_EVIDENCE_CHARS,
  MAX_LABEL_CHARS,
  MAX_QUOTE_CHARS,
  MAX_RELATION_NOTE_CHARS,
  MAX_TABLE_COLUMNS,
  MAX_TABLE_ROWS,
  MAX_TIMELINE_POINTS,
  buildFallbackFigure,
  parseStoredDiagramJson,
  sanitizeArticleFigure,
  sanitizeDigestMap,
  validateStoredDiagram,
} from "../src/features/digest/figure";

const fallback = {
  title: "テスト記事",
  summary: "これはテスト用の要約です。二つ目の文です。",
};

describe("digest diagram type schemas", () => {
  const body =
    "Engine A: 148 ms, 61.2% accuracy. Engine B: 212 ms, 65.4% accuracy. Price fell 25% after the change.";

  it("validates compare (table + bars)", () => {
    const result = sanitizeArticleFigure(
      {
        articleType: "ベンチマーク",
        type: "compare",
        confidence: 0.9,
        label: "エンジン比較",
        unit: "公式値",
        conclusion: "Engine A is faster while B is more accurate.",
        summaryLines: ["line1", "line2", "line3"],
        compare: {
          columns: ["Latency", "Accuracy"],
          rows: [
            {
              label: "Engine A",
              cells: ["148 ms", "61.2%"],
              quote: "Engine A: 148 ms, 61.2% accuracy.",
              focus: true,
            },
            {
              label: "Engine B",
              cells: ["212 ms", "65.4%"],
              quote: "Engine B: 212 ms, 65.4% accuracy.",
            },
          ],
          bars: [
            {
              title: "Latency",
              unit: "ms",
              items: [
                {
                  label: "Engine A",
                  value: 148,
                  quote: "Engine A: 148 ms, 61.2% accuracy.",
                  highlight: true,
                },
                {
                  label: "Engine B",
                  value: 212,
                  quote: "Engine B: 212 ms, 65.4% accuracy.",
                },
              ],
            },
          ],
        },
      },
      body,
      fallback,
    );
    expect(result.diagram.type).toBe("compare");
    if (result.diagram.type === "compare") {
      expect(result.diagram.rows).toHaveLength(2);
      expect(result.diagram.bars[0]?.items).toHaveLength(2);
      expect(result.diagram.columns).toEqual(["Latency", "Accuracy"]);
    }
    expect(result.summaryLines).toEqual(["line1", "line2", "line3"]);
  });

  it("validates bars, causal, flow, before_after, argument and relations", () => {
    const bars = sanitizeArticleFigure(
      {
        articleType: "ベンチマーク",
        type: "bars",
        confidence: 0.9,
        label: "速度",
        conclusion: "Aが速い。",
        summaryLines: ["a", "b", "c"],
        bars: {
          groups: [
            {
              items: [
                {
                  label: "Engine A",
                  value: 148,
                  unit: "ms",
                  quote: "Engine A: 148 ms, 61.2% accuracy.",
                  highlight: true,
                },
              ],
            },
          ],
        },
      },
      body,
      fallback,
    );
    expect(bars.diagram.type).toBe("bars");

    const causalBody =
      "At 14:02 config changed. 24 min outage followed with 38% errors and 14x DB load. At 14:26 recovery completed.";
    const causal = sanitizeArticleFigure(
      {
        articleType: "障害ポストモーテム",
        type: "causal",
        confidence: 0.92,
        label: "障害の因果",
        conclusion: "設定変更が連鎖を生んだ。",
        summaryLines: ["x", "y", "z"],
        causal: {
          chain: [
            { label: "起点", text: "設定変更", role: "origin" },
            { label: "連鎖", text: "エラー38%", role: "middle" },
            { label: "結果", text: "24分間停止", role: "impact" },
          ],
          timeline: [
            { time: "14:02", text: "設定変更", tone: "warn" },
            { time: "14:26", text: "復旧", tone: "ok" },
          ],
          quotes: ["24 min outage followed with 38% errors"],
        },
      },
      causalBody,
      { ...fallback, summary: "障害の要約。" },
    );
    expect(causal.diagram.type).toBe("causal");
    if (causal.diagram.type === "causal") {
      expect(causal.diagram.chain).toHaveLength(3);
      expect(causal.diagram.timeline).toHaveLength(2);
      expect(causal.diagram.quotes).toHaveLength(1);
      expect(causal.diagram.chain[0]?.role).toBe("origin");
    }

    const flow = sanitizeArticleFigure(
      {
        articleType: "仕組み解説",
        type: "flow",
        confidence: 0.9,
        label: "処理フロー",
        conclusion: "上から順に処理する。",
        summaryLines: ["a", "b", "c"],
        flow: {
          steps: [
            { title: "端末が新IPを取得", sub: "ここでは番号なし", key: false },
            { title: "同じ接続IDで送信", sub: "セッション継続", key: true },
          ],
        },
      },
      body,
      fallback,
    );
    expect(flow.diagram.type).toBe("flow");

    const ba = sanitizeArticleFigure(
      {
        articleType: "リリースノート",
        type: "before_after",
        confidence: 0.9,
        label: "変更点",
        conclusion: "遅延が下がった。",
        summaryLines: ["a", "b", "c"],
        before_after: {
          items: [
            {
              topic: "性能",
              before: "148 ms",
              after: "212 ms",
            },
          ],
          quotes: ["Engine A: 148 ms, 61.2% accuracy."],
        },
      },
      body,
      fallback,
    );
    expect(ba.diagram.type).toBe("before_after");

    const argBody =
      "Local-first shifts complexity to clients. It speeds up response time. Schema migration and conflict resolution are heavy. It works for single-user reading apps.";
    const arg = sanitizeArticleFigure(
      {
        articleType: "設計論",
        type: "argument",
        confidence: 0.9,
        label: "論点マップ",
        conclusion: "適用範囲次第。",
        summaryLines: ["a", "b", "c"],
        argument: {
          claim: "Local-first shifts complexity to clients.",
          evidence: ["応答速度の向上", "API設計の削減"],
          counterpoints: ["移行と競合解決が重い"],
          verdict: "単一ユーザーなら有効。",
          quotes: ["Local-first shifts complexity to clients."],
        },
      },
      argBody,
      fallback,
    );
    expect(arg.diagram.type).toBe("argument");

    const relations = sanitizeArticleFigure(
      {
        articleType: "業界動向",
        type: "relations",
        confidence: 0.9,
        label: "関係リスト",
        conclusion: "価格競争が進む。",
        summaryLines: ["a", "b", "c"],
        relations: {
          items: [
            {
              from: "DevCo",
              relation: "値下げ",
              to: "商用API",
              note: "価格は25%低下",
              tone: "coral",
            },
          ],
          quotes: ["Price fell 25% after the change."],
        },
      },
      body,
      fallback,
    );
    expect(relations.diagram.type).toBe("relations");
  });
});

describe("numeric verification against article body", () => {
  const body = "Engine A: 148 ms. Engine B: 212 ms.";

  it("drops fabricated numbers and bars without matching quotes", () => {
    const result = sanitizeArticleFigure(
      {
        articleType: "ベンチマーク",
        type: "bars",
        confidence: 0.9,
        label: "速度",
        conclusion: "比較結果。",
        summaryLines: ["a", "b", "c"],
        bars: {
          groups: [
            {
              items: [
                {
                  label: "Engine A",
                  value: 148,
                  quote: "Engine A: 148 ms.",
                },
                {
                  label: "Engine B",
                  value: 999,
                  quote: "Engine B: 999 ms.",
                },
                {
                  label: "Engine B",
                  value: 999,
                  quote: "Engine B: 212 ms.",
                },
                {
                  label: "Engine B",
                  value: 212,
                  quote: "Engine B: 212 ms.",
                },
              ],
            },
          ],
        },
      },
      body,
      fallback,
    );
    expect(result.diagram.type).toBe("bars");
    if (result.diagram.type === "bars") {
      const items = result.diagram.groups[0]?.items ?? [];
      expect(items.map((item) => item.value)).toEqual([148, 212]);
    }
  });

  it("falls back to none when all numeric bars are dropped", () => {
    const result = sanitizeArticleFigure(
      {
        articleType: "ベンチマーク",
        type: "bars",
        confidence: 0.9,
        label: "速度",
        conclusion: "比較結果。",
        summaryLines: ["a", "b", "c"],
        bars: {
          groups: [
            {
              items: [
                {
                  label: "Engine A",
                  value: 999,
                  quote: "Engine A: 148 ms.",
                },
              ],
            },
          ],
        },
      },
      body,
      fallback,
    );
    expect(result.diagram.type).toBe("none");
    if (result.diagram.type === "none") {
      expect(result.diagram.reason).not.toContain("図解失敗");
    }
  });

  it("downgrades compare to bars when the table rows are unverifiable", () => {
    const result = sanitizeArticleFigure(
      {
        articleType: "比較",
        type: "compare",
        confidence: 0.85,
        label: "比較",
        conclusion: "結論。",
        summaryLines: ["a", "b", "c"],
        compare: {
          columns: ["Latency"],
          rows: [
            {
              label: "Engine A",
              cells: ["999 ms"],
              quote: "Engine A: 148 ms.",
            },
          ],
          bars: [
            {
              items: [
                {
                  label: "Engine A",
                  value: 148,
                  quote: "Engine A: 148 ms.",
                },
              ],
            },
          ],
        },
      },
      body,
      fallback,
    );
    expect(result.diagram.type).toBe("bars");
  });

  it("drops nodes containing numbers absent from the body and falls back to none", () => {
    const result = sanitizeArticleFigure(
      {
        articleType: "仕組み解説",
        type: "flow",
        confidence: 0.9,
        label: "フロー",
        conclusion: "結論。",
        summaryLines: ["a", "b", "c"],
        flow: {
          steps: [
            { title: "999 ms でタイムアウト", sub: "missing" },
            { title: "500 ms で再試行", sub: "also missing" },
          ],
        },
      },
      body,
      fallback,
    );
    expect(result.diagram.type).toBe("none");
  });
});

describe("element and label limits", () => {
  it("caps chain nodes, timeline points, and truncates timeline labels", () => {
    const times = Array.from({ length: 9 }, (_, i) => `${i + 1}:00`);
    const body = times.join(" ");
    const result = sanitizeArticleFigure(
      {
        articleType: "障害",
        type: "causal",
        confidence: 0.9,
        label: "長いラベル".repeat(10),
        conclusion: "結論。",
        summaryLines: ["a", "b", "c"],
        causal: {
          chain: Array.from({ length: 8 }, (_, i) => ({
            label: "連鎖",
            text: `ステップ${i + 1}`,
            role: i === 0 ? "origin" : "middle",
          })),
          timeline: times.map((time) => ({
            time,
            text: "出来事",
            tone: "neutral",
          })),
        },
      },
      body,
      fallback,
    );
    expect(result.diagram.type).toBe("causal");
    if (result.diagram.type === "causal") {
      expect(result.diagram.chain.length).toBeLessThanOrEqual(MAX_DIAGRAM_NODES);
      expect(result.diagram.timeline.length).toBeLessThanOrEqual(
        MAX_TIMELINE_POINTS,
      );
      expect(result.diagram.label.length).toBeLessThanOrEqual(MAX_LABEL_CHARS);
    }
  });

  it("caps compare columns/rows/bars and truncates labels", () => {
    const body = "10 units 20 units 30 units 40 units 50 units";
    const result = sanitizeArticleFigure(
      {
        articleType: "比較",
        type: "compare",
        confidence: 0.9,
        label: "very long label ".repeat(4),
        conclusion: "結論。",
        summaryLines: ["a", "b", "c"],
        compare: {
          columns: ["A", "B", "C", "D", "E"],
          rows: Array.from({ length: 7 }, (_, i) => ({
            label: `Row ${String.fromCharCode(65 + i)} ${"あ".repeat(50)}`,
            cells: ["10", "20", "10", "20", "10"],
            quote: "10 units 20 units 30 units 40 units 50 units",
          })),
          bars: [
            {
              items: Array.from({ length: 8 }, (_, i) => ({
                label: `Item ${String.fromCharCode(65 + i)} ${"い".repeat(50)}`,
                value: 10,
                quote: "10 units",
              })),
            },
          ],
        },
      },
      body,
      fallback,
    );
    expect(result.diagram.type).toBe("compare");
    if (result.diagram.type === "compare") {
      expect(result.diagram.columns.length).toBeLessThanOrEqual(
        MAX_TABLE_COLUMNS,
      );
      expect(result.diagram.rows.length).toBeLessThanOrEqual(MAX_TABLE_ROWS);
      expect(
        result.diagram.bars[0]?.items.length ?? 0,
      ).toBeLessThanOrEqual(MAX_DIAGRAM_NODES);
      expect(result.diagram.label.length).toBeLessThanOrEqual(MAX_LABEL_CHARS);
      expect(result.diagram.rows[0]?.label.length).toBeLessThanOrEqual(
        MAX_LABEL_CHARS,
      );
      expect(result.diagram.rows[0]?.cells.length).toBeLessThanOrEqual(
        MAX_TABLE_COLUMNS,
      );
    }
  });

  it("caps flow steps and argument evidence lengths/counts", () => {
    const flowRaw = {
      articleType: "仕組み",
      type: "flow",
      confidence: 0.9,
      label: "フロー",
      conclusion: "結論。",
      summaryLines: ["a", "b", "c"],
      flow: {
        steps: Array.from({ length: 8 }, (_, i) => ({
          title: `手順${String.fromCharCode(65 + i)}`,
        })),
      },
    };
    const flow = sanitizeArticleFigure(flowRaw, "本文だけ", fallback);
    expect(flow.diagram.type).toBe("flow");
    if (flow.diagram.type === "flow") {
      expect(flow.diagram.steps.length).toBeLessThanOrEqual(MAX_DIAGRAM_NODES);
    }

    const arg = sanitizeArticleFigure(
      {
        articleType: "設計論",
        type: "argument",
        confidence: 0.9,
        label: "論点",
        conclusion: "結論。",
        summaryLines: ["a", "b", "c"],
        argument: {
          claim: "主張",
          evidence: Array.from({ length: 5 }, () => "根拠".repeat(30)),
          counterpoints: ["反論"],
          verdict: "線引き",
        },
      },
      "主張 反論 線引き",
      fallback,
    );
    expect(arg.diagram.type).toBe("argument");
    if (arg.diagram.type === "argument") {
      expect(arg.diagram.evidence.length).toBeLessThanOrEqual(3);
      expect(arg.diagram.evidence[0]?.length ?? 0).toBeLessThanOrEqual(
        MAX_EVIDENCE_CHARS,
      );
    }
  });
});

describe("none fallback behavior", () => {
  it("falls back to none on schema mismatch and preserves fallback summary", () => {
    const result = sanitizeArticleFigure(
      { type: "causal", confidence: 0.9, causal: { chain: "broken" } },
      "本文",
      fallback,
    );
    expect(result.diagram.type).toBe("none");
    expect(result.conclusion).toContain("テスト用の要約");
    expect(result.summaryLines.length).toBeGreaterThan(0);
    if (result.diagram.type === "none") {
      expect(result.diagram.reason).not.toContain("図解失敗");
      expect(result.diagram.reason).not.toContain("失敗");
    }
  });

  it("forces none when confidence is low", () => {
    const result = sanitizeArticleFigure(
      {
        articleType: "仕組み",
        type: "flow",
        confidence: 0.2,
        label: "フロー",
        conclusion: "結論。",
        summaryLines: ["a", "b", "c"],
        flow: { steps: [{ title: "A" }, { title: "B" }] },
      },
      "本文",
      fallback,
    );
    expect(result.diagram.type).toBe("none");
  });

  it("replaces forbidden failure wording in none reasons", () => {
    const result = sanitizeArticleFigure(
      {
        articleType: "読み物",
        type: "none",
        confidence: 0.2,
        label: "",
        conclusion: "結論。",
        summaryLines: ["a", "b", "c"],
        none: {
          reason: "図解失敗のため",
          quote: "これはテスト用の要約です。",
          points: ["要点1", "要点2"],
        },
      },
      "これはテスト用の要約です。二つ目の文です。",
      fallback,
    );
    expect(result.diagram.type).toBe("none");
    if (result.diagram.type === "none") {
      expect(result.diagram.reason).not.toContain("失敗");
      expect(result.diagram.points).toHaveLength(2);
    }
  });

  it("builds a fallback figure without throwing", () => {
    const result = buildFallbackFigure(fallback);
    expect(result.diagram.type).toBe("none");
    expect(result.conclusion.length).toBeGreaterThan(0);
  });
});

describe("today's map validation", () => {
  const articles = [
    { id: "a", title: "A" },
    { id: "b", title: "B" },
    { id: "c", title: "C" },
    { id: "d", title: "D" },
  ];

  it("drops unknown article IDs and fills uncovered articles", () => {
    const map = sanitizeDigestMap(
      {
        groups: [
          { name: "AI基盤", tone: "teal", articleIds: ["a", "missing", "a"] },
          { name: "設計", tone: "coral", articleIds: ["b"] },
        ],
        relations: [
          {
            kind: "followup",
            fromArticleId: "a",
            toArticleId: "b",
            description: "続報の関係",
          },
          {
            kind: "conflict",
            fromArticleId: "a",
            toArticleId: "missing",
            description: "存在しないID",
          },
          {
            kind: "related",
            fromArticleId: "c",
            toArticleId: "c",
            description: "自己参照",
          },
          {
            kind: "related",
            fromArticleId: "c",
            toArticleId: "d",
            description: "x".repeat(100),
          },
        ],
      },
      articles,
    );

    const allIds = map.groups.flatMap((group) => group.articleIds);
    expect(allIds.sort()).toEqual(["a", "b", "c", "d"]);
    expect(new Set(allIds).size).toBe(4);
    expect(map.groups.some((group) => group.name === "その他")).toBe(true);
    expect(map.relations).toHaveLength(2);
    expect(map.relations[0]).toMatchObject({
      kind: "followup",
      fromArticleId: "a",
      toArticleId: "b",
    });
    expect(map.relations[1]?.description.length).toBeLessThanOrEqual(
      MAX_RELATION_NOTE_CHARS,
    );
    for (const relation of map.relations) {
      expect(articles.some((a) => a.id === relation.fromArticleId)).toBe(true);
      expect(articles.some((a) => a.id === relation.toArticleId)).toBe(true);
      expect(relation.fromArticleId).not.toBe(relation.toArticleId);
    }
  });

  it("falls back to one group when the map is malformed", () => {
    const map = sanitizeDigestMap({ groups: "broken" }, articles);
    expect(map.groups).toHaveLength(1);
    expect(map.groups[0]?.articleIds).toEqual(["a", "b", "c", "d"]);
    expect(map.relations).toEqual([]);
  });
});


describe("quote validation and bar group limits", () => {
  it("validates long quotes against the body before truncating for display", () => {
    const longQuote = `Start ${"word ".repeat(60)}148 ms end`;
    expect(longQuote.length).toBeGreaterThan(MAX_QUOTE_CHARS);
    const result = sanitizeArticleFigure(
      {
        articleType: "ベンチマーク",
        type: "bars",
        confidence: 0.9,
        label: "速度",
        conclusion: "結論。",
        summaryLines: ["a", "b", "c"],
        bars: {
          groups: [
            {
              items: [
                {
                  label: "Engine A",
                  value: 148,
                  quote: longQuote,
                },
              ],
            },
          ],
        },
      },
      longQuote,
      fallback,
    );
    expect(result.diagram.type).toBe("bars");
    if (result.diagram.type === "bars") {
      const item = result.diagram.groups[0]?.items[0];
      expect(item?.value).toBe(148);
      expect(item?.quote.length ?? 0).toBeLessThanOrEqual(MAX_QUOTE_CHARS);
    }
  });

  it("rejects a long quote whose full text is absent from the body", () => {
    const prefix = `Start ${"word ".repeat(60)}`;
    const body = `${prefix}148 ms end`;
    const fabricated = `${prefix}148 ms other`;
    const result = sanitizeArticleFigure(
      {
        articleType: "ベンチマーク",
        type: "bars",
        confidence: 0.9,
        label: "速度",
        conclusion: "結論。",
        summaryLines: ["a", "b", "c"],
        bars: {
          groups: [
            {
              items: [
                { label: "Engine A", value: 148, quote: fabricated },
              ],
            },
          ],
        },
      },
      body,
      fallback,
    );
    expect(result.diagram.type).toBe("none");
  });

  it("caps bar groups at the same limit stated in the prompt", () => {
    const body = "10 units 20 units 30 units";
    const group = (value: number) => ({
      title: "g",
      items: [{ label: "Item", value, quote: "10 units 20 units 30 units" }],
    });
    const result = sanitizeArticleFigure(
      {
        articleType: "比較",
        type: "bars",
        confidence: 0.9,
        label: "比較",
        conclusion: "結論。",
        summaryLines: ["a", "b", "c"],
        bars: { groups: [group(10), group(20), group(30)] },
      },
      body,
      fallback,
    );
    expect(result.diagram.type).toBe("bars");
    if (result.diagram.type === "bars") {
      expect(result.diagram.groups.length).toBeLessThanOrEqual(MAX_BAR_GROUPS);
      expect(result.diagram.groups).toHaveLength(MAX_BAR_GROUPS);
    }
  });
});

describe("stored diagram validation", () => {
  it("validates stored diagram JSON with type-specific zod schemas", () => {
    const valid = {
      type: "compare",
      label: "比較",
      columns: ["Latency"],
      rows: [
        {
          label: "Engine A",
          cells: ["148 ms"],
          quote: "Engine A: 148 ms",
          focus: true,
        },
      ],
      bars: [
        {
          items: [
            {
              label: "Engine A",
              value: 148,
              unit: "ms",
              quote: "Engine A: 148 ms",
              highlight: true,
            },
          ],
        },
      ],
    };
    expect(validateStoredDiagram(valid)?.type).toBe("compare");
    expect(
      validateStoredDiagram({ type: "bars", label: "x", groups: "broken" }),
    ).toBeNull();
    expect(validateStoredDiagram({ type: "unknown" })).toBeNull();
  });

  it("falls back to none when stored diagram JSON is malformed", () => {
    const fallbackDiagram = parseStoredDiagramJson(
      JSON.stringify({ type: "causal", label: "x", chain: "broken" }),
      { summaryJa: "保存済みの要約です。", titleJa: "保存済みタイトル" },
    );
    expect(fallbackDiagram.type).toBe("none");
    if (fallbackDiagram.type === "none") {
      expect(fallbackDiagram.quote).toContain("保存済みの要約");
      expect(fallbackDiagram.reason).not.toContain("失敗");
    }

    const invalidJson = parseStoredDiagramJson("not json", {
      summaryJa: "",
      titleJa: "タイトル",
    });
    expect(invalidJson.type).toBe("none");
  });
});
