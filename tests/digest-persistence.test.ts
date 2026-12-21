import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const hoisted = vi.hoisted(() => {
  const state = {
    articles: [] as Row[],
    digests: [] as Row[],
    digestItems: [] as Row[],
    batchCalls: 0,
    batchStatements: [] as Array<{ kind: string; hasConflict?: boolean }>,
  };
  return { state };
});

vi.mock("void/db", async () => {
  const schema = await import("../db/schema");

  const columnProp = new WeakMap<object, { prop: string; table: object }>();
  for (const table of Object.values(schema)) {
    if (!table || typeof table !== "object") continue;
    const columns = (table as unknown as Record<PropertyKey, unknown>)[
      Symbol.for("drizzle:Columns")
    ] as Record<string, unknown> | undefined;
    if (!columns) continue;
    for (const [prop, col] of Object.entries(columns)) {
      if (col && typeof col === "object") {
        columnProp.set(col, { prop, table: table as object });
      }
    }
  }

  const tableName = (table: unknown): string => {
    if (table === schema.articles) return "articles";
    if (table === schema.digests) return "digests";
    if (table === schema.digestItems) return "digest_items";
    return String((table as Record<PropertyKey, unknown>)?.[Symbol.for("drizzle:Name")]);
  };

  type Cond =
    | { op: "eq"; col: object; val: unknown }
    | { op: "inArray"; col: object; vals: unknown[] }
    | { op: "and" | "or"; conds: Cond[] };

  const colInfo = (col: object) => {
    const info = columnProp.get(col);
    return {
      prop: info?.prop ?? (col as { name?: string }).name ?? "",
      table: info?.table,
    };
  };

  const matches = (row: Row, cond: Cond | undefined): boolean => {
    if (!cond) return true;
    if (cond.op === "eq") {
      const { prop } = colInfo(cond.col);
      return row[prop] === cond.val;
    }
    if (cond.op === "inArray") {
      const { prop } = colInfo(cond.col);
      return cond.vals.includes(row[prop]);
    }
    if (cond.op === "and") return cond.conds.every((c) => matches(row, c));
    return cond.conds.some((c) => matches(row, c));
  };

  const rowsFor = (table: unknown): Row[] => {
    const name = tableName(table);
    if (name === "articles") return hoisted.state.articles;
    if (name === "digests") return hoisted.state.digests;
    if (name === "digest_items") return hoisted.state.digestItems;
    return [];
  };

  const project = (row: Row, fields: unknown): Row => {
    if (!fields || typeof fields !== "object") return { ...row };
    const out: Row = {};
    for (const [key, col] of Object.entries(fields as Record<string, unknown>)) {
      const { prop } = colInfo(col as object);
      out[key] = row[prop];
    }
    return out;
  };

  const makeSelect = (fields?: unknown) => {
    let table: unknown;
    let cond: Cond | undefined;
    const query = {
      from(t: unknown) {
        table = t;
        return query;
      },
      where(c: Cond) {
        cond = c;
        return query;
      },
      orderBy() {
        return query;
      },
      limit(n: number) {
        return Promise.resolve(
          rowsFor(table)
            .filter((row) => matches(row, cond))
            .slice(0, n)
            .map((row) => project(row, fields)),
        );
      },
      then(
        resolve: (value: Row[]) => unknown,
        reject?: (err: unknown) => unknown,
      ) {
        return Promise.resolve(
          rowsFor(table)
            .filter((row) => matches(row, cond))
            .map((row) => project(row, fields)),
        ).then(resolve, reject);
      },
    };
    return query;
  };

  const applyUpdate = (
    table: unknown,
    setValues: Row,
    cond: Cond | undefined,
    fields?: unknown,
  ): Row[] => {
    const updated: Row[] = [];
    const rows = rowsFor(table);
    for (let i = 0; i < rows.length; i++) {
      if (matches(rows[i]!, cond)) {
        rows[i] = { ...rows[i]!, ...setValues };
        updated.push(project(rows[i]!, fields));
      }
    }
    return updated;
  };

  const makeUpdate = (table: unknown) => {
    let setValues: Row = {};
    let cond: Cond | undefined;
    const query = {
      set(v: Row) {
        setValues = v;
        return query;
      },
      where(c: Cond) {
        cond = c;
        return query;
      },
      returning(fields?: unknown) {
        return Promise.resolve(applyUpdate(table, setValues, cond, fields));
      },
      then(
        resolve: (value: Row[]) => unknown,
        reject?: (err: unknown) => unknown,
      ) {
        return Promise.resolve(applyUpdate(table, setValues, cond)).then(
          resolve,
          reject,
        );
      },
    };
    return query;
  };

  const makeInsert = (table: unknown) => {
    let values: Row = {};
    let conflict: { set: Row } | undefined;
    const query = {
      values(v: Row) {
        values = v;
        return query;
      },
      onConflictDoUpdate(config: { target?: unknown; set: Row }) {
        conflict = config;
        return query;
      },
      onConflictDoNothing() {
        return query;
      },
      __statement: true as const,
      kind: "insert" as const,
      table,
      getValues: () => values,
      getConflict: () => conflict,
      then(
        resolve: (value: unknown) => unknown,
        reject?: (err: unknown) => unknown,
      ) {
        try {
          const rows = rowsFor(table);
          const existing = rows.find((row) => row.id === values.id);
          if (existing) {
            if (!conflict) throw new Error("UNIQUE constraint failed");
            Object.assign(existing, conflict.set);
          } else {
            rows.push({ ...values });
          }
          return Promise.resolve(undefined).then(resolve, reject);
        } catch (err) {
          if (reject) return Promise.reject(err).catch(reject);
          throw err;
        }
      },
    };
    return query;
  };

  const makeDelete = (table: unknown) => {
    let cond: Cond | undefined;
    const query = {
      where(c: Cond) {
        cond = c;
        return query;
      },
      __statement: true as const,
      kind: "delete" as const,
      table,
      cond: () => cond,
      then(
        resolve: (value: unknown) => unknown,
        reject?: (err: unknown) => unknown,
      ) {
        const rows = rowsFor(table);
        const kept = rows.filter((row) => !matches(row, cond));
        rows.length = 0;
        rows.push(...kept);
        return Promise.resolve(undefined).then(resolve, reject);
      },
    };
    return query;
  };

  const db = {
    select: (fields?: unknown) => makeSelect(fields),
    update: (table: unknown) => makeUpdate(table),
    insert: (table: unknown) => makeInsert(table),
    delete: (table: unknown) => makeDelete(table),
    async batch(statements: Array<Record<string, unknown>>) {
      hoisted.state.batchCalls++;
      hoisted.state.batchStatements = statements.map((s) => ({
        kind: String(s.kind),
        hasConflict: typeof s.getConflict === "function" ? Boolean((s.getConflict as () => unknown)()) : undefined,
      }));
      // Execute sequentially like a D1 batch transaction.
      for (const statement of statements) {
        await statement;
      }
      return [];
    },
  };

  return {
    db,
    and: (...conds: Cond[]) => ({ op: "and" as const, conds }),
    or: (...conds: Cond[]) => ({ op: "or" as const, conds }),
    eq: (col: object, val: unknown) => ({ op: "eq" as const, col, val }),
    inArray: (col: object, vals: unknown[]) => ({
      op: "inArray" as const,
      col,
      vals,
    }),
    asc: () => undefined,
    desc: () => undefined,
  };
});

vi.mock("../src/server/bootstrap", () => ({
  ensureSeeded: vi.fn(async () => undefined),
  parseTagsJson: (raw: string): string[] => {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((v): v is string => typeof v === "string").slice(0, 3)
        : [];
    } catch {
      return [];
    }
  },
}));

import { setDigestReadState } from "../src/features/digest/queries";
import { runDigestGeneration } from "../src/features/digest/generate";
import { formatJstDateKey } from "../src/shared/time";

beforeEach(() => {
  hoisted.state.articles = [];
  hoisted.state.digests = [];
  hoisted.state.digestItems = [];
  hoisted.state.batchCalls = 0;
  hoisted.state.batchStatements = [];
});

describe("setDigestReadState", () => {
  it("only updates saved articles and returns the actual updated count", async () => {
    hoisted.state.articles = [
      { id: "a", status: "saved", isRead: 0 },
      { id: "b", status: "saved", isRead: 1 },
      { id: "c", status: "unread", isRead: 0 },
    ];
    hoisted.state.digests = [
      { id: "2026-12-21", dateKey: "2026-12-21" },
    ];
    hoisted.state.digestItems = [
      { id: "d_a", digestId: "2026-12-21", articleId: "a", isRead: 0, checkedAt: null },
      { id: "d_b", digestId: "2026-12-21", articleId: "b", isRead: 1, checkedAt: null },
      { id: "d_c", digestId: "2026-12-21", articleId: "c", isRead: 0, checkedAt: null },
    ];

    const updatedCount = await setDigestReadState({
      articleIds: ["a", "b", "c", "a", "missing"],
      read: true,
      dateKey: "2026-12-21",
    });

    expect(updatedCount).toBe(2);
    expect(hoisted.state.articles.find((r) => r.id === "a")?.isRead).toBe(1);
    expect(hoisted.state.articles.find((r) => r.id === "b")?.isRead).toBe(1);
    expect(hoisted.state.articles.find((r) => r.id === "c")?.isRead).toBe(0);
    const itemA = hoisted.state.digestItems.find((r) => r.articleId === "a");
    const itemB = hoisted.state.digestItems.find((r) => r.articleId === "b");
    const itemC = hoisted.state.digestItems.find((r) => r.articleId === "c");
    expect(itemA?.isRead).toBe(1);
    expect(itemA?.checkedAt).toEqual(expect.any(String));
    expect(itemB?.isRead).toBe(1);
    expect(itemC?.isRead).toBe(0);
    expect(itemC?.checkedAt).toBeNull();

    const undoCount = await setDigestReadState({
      articleIds: ["a", "c"],
      read: false,
      dateKey: "2026-12-21",
    });
    expect(undoCount).toBe(1);
    expect(hoisted.state.articles.find((r) => r.id === "a")?.isRead).toBe(0);
    expect(hoisted.state.articles.find((r) => r.id === "c")?.isRead).toBe(0);
    expect(
      hoisted.state.digestItems.find((r) => r.articleId === "a")?.checkedAt,
    ).toBeNull();
  });
});

describe("runDigestGeneration persistence", () => {
  it("persists digest and items in one batch, upserts on conflict, and preserves checked_at", async () => {
    const now = new Date("2026-12-20T21:00:00.000Z"); // JST 2026-12-21 06:00
    const dateKey = formatJstDateKey(now);
    expect(dateKey).toBe("2026-12-21");

    hoisted.state.digests = [
      {
        id: dateKey,
        dateKey,
        title: "old",
        mapJson: "{}",
        articleCount: 1,
        generatedBy: "cron",
        generatedAt: "2026-12-20T21:00:00.000Z",
        updatedAt: "2026-12-20T21:00:00.000Z",
      },
    ];
    hoisted.state.digestItems = [
      {
        id: `${dateKey}_a`,
        digestId: dateKey,
        articleId: "a",
        position: 0,
        titleJa: "A",
        sourceName: "Source",
        url: "https://example.com/a",
        summaryJa: "概要A。",
        tagsJson: "[]",
        publishedAt: null,
        articleTypeLabel: "読み物",
        conclusion: "結論A。",
        summaryLinesJson: "[]",
        diagramJson: "{}",
        isRead: 1,
        checkedAt: "2026-12-21T00:30:00.000Z",
        createdAt: "2026-12-20T21:00:00.000Z",
      },
      {
        id: `${dateKey}_old`,
        digestId: dateKey,
        articleId: "old",
        position: 1,
        titleJa: "Old",
        sourceName: "Source",
        url: "https://example.com/old",
        summaryJa: "概要Old。",
        tagsJson: "[]",
        publishedAt: null,
        articleTypeLabel: "読み物",
        conclusion: "結論Old。",
        summaryLinesJson: "[]",
        diagramJson: "{}",
        isRead: 0,
        checkedAt: null,
        createdAt: "2026-12-20T21:00:00.000Z",
      },
    ];
    hoisted.state.articles = [
      {
        id: "a",
        url: "https://example.com/a",
        sourceId: "src",
        sourceName: "Source",
        originalTitle: "A",
        titleJa: "A",
        summaryJa: "概要A。",
        whyJa: "why",
        tagsJson: "[]",
        language: "ja",
        publishedAt: "2026-12-20T00:00:00.000Z",
        collectedAt: "2026-12-20T00:00:00.000Z",
        score: 1,
        status: "saved",
        isRead: 1,
        decidedAt: "2026-12-20T10:00:00.000Z",
        rssContentHtml: null,
        contentHtml: null,
        contentText: null,
        contentStatus: "pending",
        translatedHtml: null,
        deepCoreJa: null,
        deepTakeawayJa: null,
      },
      {
        id: "b",
        url: "https://example.com/b",
        sourceId: "src",
        sourceName: "Source",
        originalTitle: "B",
        titleJa: "B",
        summaryJa: "概要B。",
        whyJa: "why",
        tagsJson: "[]",
        language: "ja",
        publishedAt: "2026-12-20T00:00:00.000Z",
        collectedAt: "2026-12-20T00:00:00.000Z",
        score: 1,
        status: "saved",
        isRead: 0,
        decidedAt: "2026-12-20T09:00:00.000Z",
        rssContentHtml: null,
        contentHtml: null,
        contentText: null,
        contentStatus: "pending",
        translatedHtml: null,
        deepCoreJa: null,
        deepTakeawayJa: null,
      },
    ];

    let fetchCalls = 0;
    const fetcher: typeof fetch = async () => {
      fetchCalls++;
      throw new Error("should not be called when budget is exhausted");
    };

    const result = await runDigestGeneration({
      geminiApiKey: "test-key",
      generatedBy: "manual",
      now,
      timeBudgetMs: 1_000, // below the minimum remaining threshold
      fetcher,
    });

    expect(result.articleCount).toBe(2);
    expect(fetchCalls).toBe(0);
    expect(hoisted.state.batchCalls).toBe(1);
    // digest upsert + delete + 2 item inserts, all with conflict handling
    expect(hoisted.state.batchStatements.map((s) => s.kind)).toEqual([
      "insert",
      "delete",
      "insert",
      "insert",
    ]);
    expect(hoisted.state.batchStatements[0]?.hasConflict).toBe(true);
    expect(hoisted.state.batchStatements[2]?.hasConflict).toBe(true);

    expect(hoisted.state.digests).toHaveLength(1);
    expect(hoisted.state.digests[0]?.articleCount).toBe(2);
    expect(hoisted.state.digests[0]?.generatedBy).toBe("manual");

    expect(hoisted.state.digestItems.map((r) => r.articleId).sort()).toEqual([
      "a",
      "b",
    ]);
    const itemA = hoisted.state.digestItems.find((r) => r.articleId === "a");
    const itemB = hoisted.state.digestItems.find((r) => r.articleId === "b");
    expect(itemA?.checkedAt).toBe("2026-12-21T00:30:00.000Z");
    expect(itemA?.isRead).toBe(1);
    expect(itemB?.checkedAt).toBeNull();
    expect(itemB?.isRead).toBe(0);

    const diagram = JSON.parse(String(itemB?.diagramJson));
    expect(diagram.type).toBe("none");
    expect(String(diagram.reason)).not.toContain("図解失敗");
  });
});
