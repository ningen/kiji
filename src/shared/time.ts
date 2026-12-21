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
  return `${month}月${day}日`;
}

export function formatJstDateKey(date: Date = new Date()): string {
  const { year, month, day } = getJstParts(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function formatJstDateLabel(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const weekday = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    weekday: "short",
  }).format(new Date(Date.UTC(year, month - 1, day, 3)));
  return `${year}年${month}月${day}日（${weekday}）`;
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
  if (diffMin < 60) return `${Math.max(1, diffMin)}分前`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}時間前`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "昨日";
  return `${diffDays}日前`;
}

export function formatSavedDateGroup(
  iso: string | null,
  now: Date = new Date(),
): string {
  if (!iso) return "今日";
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return "今日";

  const today = getJstParts(now);
  const item = getJstParts(target);

  const todayKey = Date.UTC(today.year, today.month - 1, today.day);
  const itemKey = Date.UTC(item.year, item.month - 1, item.day);
  const diffDays = Math.round((todayKey - itemKey) / 86_400_000);

  if (diffDays <= 0) return "今日";
  if (diffDays === 1) return "昨日";
  return `${item.month}月${item.day}日`;
}
