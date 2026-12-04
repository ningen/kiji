const MONTHS_SHORT = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
] as const;

export function getJstParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const pick = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? "0");
  return {
    year: pick("year"),
    month: pick("month"),
    day: pick("day"),
    hour: pick("hour") % 24,
    minute: pick("minute"),
  };
}

export function formatHeaderDate(date: Date = new Date()): string {
  const { month, day } = getJstParts(date);
  return `${MONTHS_SHORT[Math.max(0, month - 1)]} ${day}`;
}

export function formatJstTime(iso: string | null): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  const { hour, minute } = getJstParts(parsed);
  return `${hour}:${String(minute).padStart(2, "0")}`;
}

export function formatRelativeTime(
  iso: string,
  now: Date = new Date(),
): string {
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return "";
  const diffMs = Math.max(0, now.getTime() - target.getTime());
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 60) return `${Math.max(1, diffMin)}m`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Yesterday";
  return `${diffDays}d`;
}

export function formatSavedDateGroup(
  iso: string | null,
  now: Date = new Date(),
): string {
  if (!iso) return "TODAY";
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return "TODAY";

  const today = getJstParts(now);
  const item = getJstParts(target);

  const todayKey = Date.UTC(today.year, today.month - 1, today.day);
  const itemKey = Date.UTC(item.year, item.month - 1, item.day);
  const diffDays = Math.round((todayKey - itemKey) / 86_400_000);

  if (diffDays <= 0) return "TODAY";
  if (diffDays === 1) return "YESTERDAY";
  return `${MONTHS_SHORT[Math.max(0, item.month - 1)]} ${item.day}`;
}
