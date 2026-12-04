const JAPANESE_CHAR_RE = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/;

export function hasJapaneseText(text: string): boolean {
  return JAPANESE_CHAR_RE.test(text);
}

export function needsJapaneseTitle(article: {
  originalTitle: string;
  titleJa: string;
}): boolean {
  const titleJa = article.titleJa.trim();
  if (!titleJa) return true;
  return !hasJapaneseText(titleJa);
}

export function needsJapaneseSummary(article: {
  language?: string;
  summaryJa: string;
}): boolean {
  if (article.language === "ja") return false;
  const summaryJa = article.summaryJa.trim();
  if (!summaryJa) return true;
  return !hasJapaneseText(summaryJa);
}
