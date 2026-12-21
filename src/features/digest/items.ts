export type ExistingCheckedAt = string | null | undefined;

/**
 * Preserve an existing digest_items.checked_at timestamp on regeneration.
 * If an article is newly read (e.g. marked read from Reader) and no prior
 * timestamp exists, stamp it with the regeneration time.
 */
export function resolveCheckedAt(params: {
  isRead: boolean;
  existingCheckedAt: ExistingCheckedAt;
  nowIso: string;
}): string | null {
  if (!params.isRead) return null;
  if (
    typeof params.existingCheckedAt === "string" &&
    params.existingCheckedAt.length > 0
  ) {
    return params.existingCheckedAt;
  }
  return params.nowIso;
}
