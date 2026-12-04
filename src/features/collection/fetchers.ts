import { XMLParser } from "fast-xml-parser";
import {
  DEFAULT_SOURCES,
  type DefaultSourceDefinition,
  type FeedEndpoint,
} from "./sources";

export interface RawCandidateArticle {
  url: string;
  sourceId: string;
  sourceName: string;
  title: string;
  snippet: string;
  rssContentHtml: string | null;
  language: "en" | "ja";
  publishedAt: string;
  baseSignal: number; // 0..1 normalized source popularity hint
}

const FETCH_TIMEOUT_MS = 8_000;
const USER_AGENT = "kiji-reader/1.0 (+https://kiji.nngn.dev)";

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  trimValues: true,
  parseTagValue: false,
});

export function normalizeArticleUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    const stripParams = [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "ref",
      "fbclid",
      "gclid",
    ];
    for (const key of stripParams) {
      parsed.searchParams.delete(key);
    }
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return null;
  }
}

export function detectLanguage(
  text: string,
  hint: "en" | "ja" = "en",
): "en" | "ja" {
  const jaMatches = text.match(/[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/g);
  if (jaMatches && jaMatches.length >= 3) return "ja";
  if (hint === "ja" && jaMatches && jaMatches.length >= 1) return "ja";
  return "en";
}

export function stripHtmlTags(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function asRecordArray(value: unknown): Record<string, unknown>[] {
  if (!value) return [];
  const arr = Array.isArray(value) ? value : [value];
  return arr.filter(
    (v): v is Record<string, unknown> => Boolean(v) && typeof v === "object",
  );
}

function extractText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  if (value && typeof value === "object" && "#text" in value) {
    const text = (value as { "#text"?: unknown })["#text"];
    return typeof text === "string" ? text.trim() : "";
  }
  return "";
}

function extractAtomLink(linkField: unknown): string {
  if (typeof linkField === "string") return linkField.trim();
  const links = asRecordArray(linkField);
  const alternate = links.find(
    (l) => (l["@_rel"] === "alternate" || !l["@_rel"]) && l["@_href"],
  );
  if (alternate && typeof alternate["@_href"] === "string") {
    return alternate["@_href"].trim();
  }
  const first = links.find((l) => typeof l["@_href"] === "string");
  return first && typeof first["@_href"] === "string"
    ? first["@_href"].trim()
    : "";
}

function parseIsoDate(raw: unknown): string {
  const str = extractText(raw);
  if (!str) return new Date().toISOString();
  const date = new Date(str);
  return Number.isNaN(date.getTime())
    ? new Date().toISOString()
    : date.toISOString();
}

export function parseFeedXml(
  xml: string,
  sourceId: string,
  feed: FeedEndpoint,
  maxItems = 20,
): RawCandidateArticle[] {
  let doc: Record<string, unknown>;
  try {
    doc = xmlParser.parse(xml) as Record<string, unknown>;
  } catch {
    return [];
  }

  const results: RawCandidateArticle[] = [];

  // RSS 2.0: rss.channel.item
  const rss = doc.rss as { channel?: { item?: unknown } } | undefined;
  if (rss?.channel?.item) {
    const items = asRecordArray(rss.channel.item);
    for (const item of items.slice(0, maxItems)) {
      const url = normalizeArticleUrl(extractText(item.link));
      const title = stripHtmlTags(extractText(item.title));
      if (!url || !title) continue;

      const encoded =
        extractText(item["content:encoded"]) || extractText(item.content);
      const description = extractText(item.description);
      const rssContentHtml = encoded.length > 400 ? encoded : null;
      const snippet = stripHtmlTags(description || encoded).slice(0, 600);
      const publishedAt = parseIsoDate(
        item.pubDate || item["dc:date"] || item.published,
      );

      results.push({
        url,
        sourceId,
        sourceName: feed.label,
        title,
        snippet,
        rssContentHtml,
        language: detectLanguage(`${title} ${snippet}`, feed.languageHint),
        publishedAt,
        baseSignal: 0.5,
      });
    }
    return results;
  }

  // RDF / RSS 1.0 (e.g. Hatena Bookmark): rdf:RDF.item
  const rdf = doc["rdf:RDF"] as { item?: unknown } | undefined;
  if (rdf?.item) {
    const items = asRecordArray(rdf.item);
    for (const item of items.slice(0, maxItems)) {
      const url = normalizeArticleUrl(
        extractText(item.link) || String(item["@_rdf:about"] ?? ""),
      );
      const title = stripHtmlTags(extractText(item.title));
      if (!url || !title) continue;

      const encoded = extractText(item["content:encoded"]);
      const description = extractText(item.description);
      const snippet = stripHtmlTags(description || encoded).slice(0, 600);
      const publishedAt = parseIsoDate(item["dc:date"]);
      const bookmarkCount = Number(extractText(item["hatena:bookmarkcount"]) || 0);
      const baseSignal =
        bookmarkCount > 0 ? Math.min(1, bookmarkCount / 300) : 0.5;

      results.push({
        url,
        sourceId,
        sourceName: feed.label,
        title,
        snippet,
        rssContentHtml: null,
        language: detectLanguage(`${title} ${snippet}`, feed.languageHint),
        publishedAt,
        baseSignal,
      });
    }
    return results;
  }

  // Atom: feed.entry
  const atom = doc.feed as { entry?: unknown } | undefined;
  if (atom?.entry) {
    const entries = asRecordArray(atom.entry);
    for (const entry of entries.slice(0, maxItems)) {
      const url = normalizeArticleUrl(extractAtomLink(entry.link));
      const title = stripHtmlTags(extractText(entry.title));
      if (!url || !title) continue;

      const content = extractText(entry.content);
      const summary = extractText(entry.summary);
      const rssContentHtml = content.length > 400 ? content : null;
      const snippet = stripHtmlTags(summary || content).slice(0, 600);
      const publishedAt = parseIsoDate(entry.published || entry.updated);

      results.push({
        url,
        sourceId,
        sourceName: feed.label,
        title,
        snippet,
        rssContentHtml,
        language: detectLanguage(`${title} ${snippet}`, feed.languageHint),
        publishedAt,
        baseSignal: 0.55,
      });
    }
  }

  return results;
}

async function fetchWithTimeout(
  url: string,
  fetcher: typeof fetch,
): Promise<Response> {
  return fetcher(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept:
        "application/rss+xml, application/atom+xml, application/xml, text/xml, application/json, */*;q=0.8",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
}

export async function fetchHackerNewsCandidates(
  fetcher: typeof fetch = fetch,
  maxItems = 28,
  minScore = 80,
): Promise<RawCandidateArticle[]> {
  try {
    const topRes = await fetchWithTimeout(
      "https://hacker-news.firebaseio.com/v0/topstories.json",
      fetcher,
    );
    if (!topRes.ok) return [];
    const ids = ((await topRes.json()) as number[]).slice(0, 55);

    const items = await Promise.all(
      ids.map(async (id) => {
        try {
          const res = await fetchWithTimeout(
            `https://hacker-news.firebaseio.com/v0/item/${id}.json`,
            fetcher,
          );
          if (!res.ok) return null;
          return (await res.json()) as {
            id?: number;
            title?: string;
            url?: string;
            score?: number;
            time?: number;
            type?: string;
          };
        } catch {
          return null;
        }
      }),
    );

    const candidates: RawCandidateArticle[] = [];
    for (const item of items) {
      if (!item || item.type !== "story" || !item.url || !item.title) continue;
      if ((item.score ?? 0) < minScore) continue;
      const url = normalizeArticleUrl(item.url);
      if (!url) continue;

      const publishedAt = item.time
        ? new Date(item.time * 1000).toISOString()
        : new Date().toISOString();

      candidates.push({
        url,
        sourceId: "hn",
        sourceName: "Hacker News",
        title: item.title.trim(),
        snippet: `Hacker News score: ${item.score ?? 0}`,
        rssContentHtml: null,
        language: detectLanguage(item.title, "en"),
        publishedAt,
        baseSignal: Math.min(1, (item.score ?? 80) / 500),
      });

      if (candidates.length >= maxItems) break;
    }

    return candidates;
  } catch {
    return [];
  }
}

async function fetchRssEndpoint(
  sourceId: string,
  feed: FeedEndpoint,
  fetcher: typeof fetch,
  maxItems = 18,
): Promise<RawCandidateArticle[]> {
  try {
    const res = await fetchWithTimeout(feed.url, fetcher);
    if (!res.ok) return [];
    const xml = await res.text();
    return parseFeedXml(xml, sourceId, feed, maxItems);
  } catch {
    return [];
  }
}

export async function fetchAllEnabledCandidates(
  enabledSourceIds: Set<string>,
  fetcher: typeof fetch = fetch,
): Promise<RawCandidateArticle[]> {
  const activeSources: DefaultSourceDefinition[] = DEFAULT_SOURCES.filter((s) =>
    enabledSourceIds.has(s.id),
  );

  const tasks: Array<Promise<RawCandidateArticle[]>> = [];

  for (const source of activeSources) {
    if (source.id === "hn") {
      tasks.push(fetchHackerNewsCandidates(fetcher));
    } else if (source.feeds) {
      for (const feed of source.feeds) {
        tasks.push(
          fetchRssEndpoint(
            source.id,
            feed,
            fetcher,
            source.feeds.length > 1 ? 10 : 20,
          ),
        );
      }
    }
  }

  const settled = await Promise.all(tasks);
  const seen = new Set<string>();
  const deduped: RawCandidateArticle[] = [];

  for (const batch of settled) {
    for (const item of batch) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      deduped.push(item);
    }
  }

  // Sort newest / highest-signal first and cap at 100 candidates for Tier 1 LLM
  deduped.sort((a, b) => {
    const timeDiff =
      new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    if (Math.abs(timeDiff) > 48 * 3600_000) return timeDiff;
    return b.baseSignal - a.baseSignal;
  });

  return deduped.slice(0, 100);
}
