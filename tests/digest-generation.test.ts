import { describe, expect, it } from "vitest";
import { planGeminiCallBudget } from "../src/features/digest/deadline";
import { resolveCheckedAt } from "../src/features/digest/items";

describe("digest generation time budget", () => {
  it("keeps existing timeout behavior when no overall deadline is set", () => {
    expect(
      planGeminiCallBudget({
        deadlineAt: null,
        defaultTimeoutMs: 45_000,
      }),
    ).toEqual({ allowed: true, timeoutMs: 45_000 });
  });

  it("caps call timeout by remaining time minus reserve", () => {
    const nowMs = 10_000;
    expect(
      planGeminiCallBudget({
        deadlineAt: nowMs + 10_000,
        nowMs,
        defaultTimeoutMs: 45_000,
      }),
    ).toEqual({ allowed: true, timeoutMs: 9_500 });

    expect(
      planGeminiCallBudget({
        deadlineAt: nowMs + 60_000,
        nowMs,
        defaultTimeoutMs: 45_000,
      }),
    ).toEqual({ allowed: true, timeoutMs: 45_000 });
  });

  it("skips calls once the remaining budget is too small", () => {
    const nowMs = 10_000;
    expect(
      planGeminiCallBudget({
        deadlineAt: nowMs + 1_500,
        nowMs,
        defaultTimeoutMs: 45_000,
      }),
    ).toEqual({ allowed: false, timeoutMs: 0 });
    expect(
      planGeminiCallBudget({
        deadlineAt: nowMs - 1,
        nowMs,
        defaultTimeoutMs: 45_000,
      }),
    ).toEqual({ allowed: false, timeoutMs: 0 });
  });
});

describe("digest checked_at preservation", () => {
  const nowIso = "2026-12-21T21:00:00.000Z";

  it("preserves an existing checked_at timestamp for read items", () => {
    expect(
      resolveCheckedAt({
        isRead: true,
        existingCheckedAt: "2026-12-21T07:30:00.000Z",
        nowIso,
      }),
    ).toBe("2026-12-21T07:30:00.000Z");
  });

  it("clears checked_at for unread items", () => {
    expect(
      resolveCheckedAt({
        isRead: false,
        existingCheckedAt: "2026-12-21T07:30:00.000Z",
        nowIso,
      }),
    ).toBeNull();
  });

  it("stamps now when a read item has no previous checked_at", () => {
    expect(
      resolveCheckedAt({
        isRead: true,
        existingCheckedAt: null,
        nowIso,
      }),
    ).toBe(nowIso);
  });
});
