export interface GeminiCallBudget {
  allowed: boolean;
  timeoutMs: number;
}

/**
 * Compute the timeout for a Gemini call under an optional overall deadline.
 * - deadlineAt === null: no overall deadline (Cron keeps existing behavior).
 * - Remaining time at or below minRemainingMs: skip the call so the caller can
 *   immediately fall back to `none` and return a response.
 * - Otherwise reserve a small final buffer and cap by defaultTimeoutMs.
 */
export function planGeminiCallBudget(params: {
  deadlineAt: number | null;
  nowMs?: number;
  defaultTimeoutMs: number;
  minRemainingMs?: number;
  reserveMs?: number;
}): GeminiCallBudget {
  if (params.deadlineAt === null) {
    return { allowed: true, timeoutMs: params.defaultTimeoutMs };
  }
  const nowMs = params.nowMs ?? Date.now();
  const remaining = params.deadlineAt - nowMs;
  const minRemainingMs = params.minRemainingMs ?? 1_500;
  if (remaining <= minRemainingMs) {
    return { allowed: false, timeoutMs: 0 };
  }
  const reserveMs = params.reserveMs ?? 500;
  const timeoutMs = Math.max(
    1_000,
    Math.min(params.defaultTimeoutMs, remaining - reserveMs),
  );
  return { allowed: true, timeoutMs };
}
