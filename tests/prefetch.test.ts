import { describe, expect, it } from "vitest";
import { runWithConcurrency } from "../src/features/collection/prefetch";

describe("runWithConcurrency", () => {
  it("respects concurrency limit and continues after individual item errors", async () => {
    let active = 0;
    let peak = 0;
    const completed: number[] = [];

    const result = await runWithConcurrency({
      items: [1, 2, 3, 4, 5, 6],
      concurrency: 2,
      timeBudgetMs: 10_000,
      worker: async (item) => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 10));
        active--;
        if (item === 3) {
          throw new Error("boom");
        }
        completed.push(item);
      },
    });

    expect(peak).toBeLessThanOrEqual(2);
    expect(result.processed).toBe(6);
    expect(result.skippedDueToBudget).toBe(0);
    expect(completed.sort((a, b) => a - b)).toEqual([1, 2, 4, 5, 6]);
  });

  it("skips remaining items when the time budget is exhausted", async () => {
    const result = await runWithConcurrency({
      items: [1, 2, 3, 4],
      concurrency: 1,
      timeBudgetMs: 1_000, // <= 1_500ms safety margin, so all items are skipped
      worker: async () => {
        // should not run
      },
    });

    expect(result.processed).toBe(0);
    expect(result.skippedDueToBudget).toBe(4);
  });
});
