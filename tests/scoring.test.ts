import { describe, expect, it } from "vitest";
import {
  clampWeight,
  computePersonalizedScore,
} from "../src/features/personalization/scoring";

describe("personalization scoring", () => {
  it("boosts score for positive tag and source weights and penalizes negative ones", () => {
    const boosted = computePersonalizedScore({
      baseRelevance: 70,
      tags: ["Backend", "Cloudflare"],
      tagWeights: { Backend: 2, Cloudflare: 1 },
      sourceWeight: 1.5,
    });
    const penalized = computePersonalizedScore({
      baseRelevance: 70,
      tags: ["Crypto"],
      tagWeights: { Crypto: -3 },
      sourceWeight: -1,
    });

    expect(boosted).toBeGreaterThan(70);
    expect(penalized).toBeLessThan(70);
  });

  it("clamps weights within safe bounds", () => {
    expect(clampWeight(999)).toBe(15);
    expect(clampWeight(-999)).toBe(-10);
  });
});
