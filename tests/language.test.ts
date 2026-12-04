import { describe, expect, it } from "vitest";
import {
  hasJapaneseText,
  needsJapaneseSummary,
  needsJapaneseTitle,
} from "../src/shared/language";

describe("language helpers", () => {
  it("detects Japanese characters", () => {
    expect(hasJapaneseText("Cloudflare D1 の内部設計")).toBe(true);
    expect(hasJapaneseText("Rustで書くHTTPサーバ")).toBe(true);
    expect(hasJapaneseText("カタカナ")).toBe(true);
    expect(hasJapaneseText("D1 Internals and SQLite")).toBe(false);
    expect(hasJapaneseText("")).toBe(false);
  });

  it("identifies articles needing a Japanese title", () => {
    expect(
      needsJapaneseTitle({
        originalTitle: "D1 Internals",
        titleJa: "D1 Internals",
      }),
    ).toBe(true);
    expect(
      needsJapaneseTitle({
        originalTitle: "D1 Internals",
        titleJa: "",
      }),
    ).toBe(true);
    expect(
      needsJapaneseTitle({
        originalTitle: "D1 Internals",
        titleJa: "D1 の内部設計",
      }),
    ).toBe(false);
  });

  it("identifies English articles needing a Japanese summary", () => {
    expect(
      needsJapaneseSummary({
        language: "en",
        summaryJa: "SQLite at the edge with Cloudflare Workers.",
      }),
    ).toBe(true);
    expect(
      needsJapaneseSummary({
        language: "en",
        summaryJa: "Cloudflare Workers 上で SQLite を動かす設計解説。",
      }),
    ).toBe(false);
    expect(
      needsJapaneseSummary({
        language: "ja",
        summaryJa: "English snippet on Japanese article",
      }),
    ).toBe(false);
  });
});
