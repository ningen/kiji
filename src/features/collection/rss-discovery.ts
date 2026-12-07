import { XMLParser } from "fast-xml-parser";
import { parseHTML } from "linkedom";
import type { DiscoveredFeedDto } from "../../shared/types";
import { detectLanguage, normalizeArticleUrl, parseFeedXml, stripHtmlTags } from "./fetchers";

const DISCOVERY_TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 5;
const USER_AGENT = "kiji-reader/1.0 (+https://kiji.nngn.dev)";

const HATENA_HOSTS = [
  "hatenablog.com",
  "hatenablog.jp",
  "hateblo.jp",
  "hatenadiary.jp",
  "hatenadiary.com",
];

const GENERAL_FEED_PATHS = [
  "/feed.xml",
  "/atom.xml",
  "/rss.xml",
  "/index.xml",
  "/feed",
  "/rss",
];

const HATENA_FEED_PATHS = ["/rss", "/feed"];

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  trimValues: true,
  parseTagValue: false,
});

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

export class FeedDiscoveryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FeedDiscoveryError";
  }
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = nums as [number, number, number, number];

  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0) return true; // 192.0.0.0/16 reserved
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIpv6(rawHost: string): boolean {
  const host = rawHost.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host.includes(":")) return false;

  if (host === "::" || host === "::1" || host === "0:0:0:0:0:0:0:1") {
    return true;
  }
  if (host.startsWith("fe80:") || host.startsWith("fe9") || host.startsWith("fea") || host.startsWith("feb")) {
    return true; // fe80::/10 link-local
  }
  if (host.startsWith("fc") || host.startsWith("fd")) {
    return true; // fc00::/7 ULA
  }
  if (host.startsWith("ff")) {
    return true; // multicast
  }
  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (host.startsWith("::ffff:")) {
    const mapped = host.slice("::ffff:".length);
    if (isPrivateOrReservedIpv4(mapped)) return true;
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1]!, 16);
      const lo = parseInt(hexMatch[2]!, 16);
      const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      if (isPrivateOrReservedIpv4(ipv4)) return true;
    }
  }
  return false;
}

/**
 * SSRF guard: rejects non-HTTP(S), credentials, localhost, loopback,
 * link-local, private IPv4/IPv6, and numeric/hex IP obfuscations.
 */
export function assertSafePublicUrl(rawInput: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawInput.trim());
  } catch {
    throw new UnsafeUrlError("有効な URL を入力してください");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new UnsafeUrlError("http:// または https:// の URL のみ指定できます");
  }

  if (parsed.username || parsed.password) {
    throw new UnsafeUrlError("認証情報を含む URL は指定できません");
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) {
    throw new UnsafeUrlError("ホスト名が不正です");
  }

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new UnsafeUrlError("ローカルまたは内部ネットワークの URL は指定できません");
  }

  // Reject pure integer / hex / octal IPv4 obfuscations (e.g., 2130706433, 0x7f000001)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
    throw new UnsafeUrlError("数値IPアドレス形式の URL は指定できません");
  }

  if (isPrivateOrReservedIpv4(host) || isPrivateOrReservedIpv6(host)) {
    throw new UnsafeUrlError("プライベート・ローカルIPアドレスには接続できません");
  }

  // Also reject octal/hex dotted IPv4 like 0177.0.0.1
  if (/^(0[0-7]+|0x[0-9a-f]+)(\.(0[0-7]+|0x[0-9a-f]+|\d+)){1,3}$/i.test(host)) {
    throw new UnsafeUrlError("不正なIPアドレス形式の URL は指定できません");
  }

  return parsed;
}

export function normalizeUserInputUrl(raw: string): URL {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new UnsafeUrlError("URL を入力してください");
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return assertSafePublicUrl(withScheme);
}

/**
 * Safe fetch with SSRF validation on every redirect hop, max redirect limit, and timeout.
 */
export async function safePublicFetch(
  url: string,
  options?: {
    fetcher?: typeof fetch;
    accept?: string;
    timeoutMs?: number;
  },
): Promise<{ response: Response; finalUrl: string }> {
  const fetcher = options?.fetcher ?? fetch;
  let currentUrl = assertSafePublicUrl(url).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetcher(currentUrl, {
      method: "GET",
      redirect: "manual",
      headers: {
        "User-Agent": USER_AGENT,
        Accept:
          options?.accept ??
          "application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.5",
      },
      signal: AbortSignal.timeout(options?.timeoutMs ?? DISCOVERY_TIMEOUT_MS),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) {
        return { response: res, finalUrl: currentUrl };
      }
      if (hop === MAX_REDIRECTS) {
        throw new FeedDiscoveryError("リダイレクト回数の上限を超えました");
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = assertSafePublicUrl(nextUrl).toString();
      continue;
    }

    return { response: res, finalUrl: currentUrl };
  }

  throw new FeedDiscoveryError("リダイレクト回数の上限を超えました");
}

export function isHatenaBlogHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return HATENA_HOSTS.some((h) => lower === h || lower.endsWith(`.${h}`));
}

function isHatenaBlogHtml(html: string): boolean {
  return (
    html.includes("cdn.blog.st-hatena.com") ||
    html.includes("hatenablog-parts.com") ||
    html.includes("blog.hatena.ne.jp") ||
    /data-blog-uri=/i.test(html)
  );
}

function extractFeedTitleAndSiteUrl(
  xml: string,
  fallbackUrl: string,
): { title: string | null; siteUrl: string | null; isValidFeed: boolean } {
  let doc: Record<string, unknown>;
  try {
    doc = xmlParser.parse(xml) as Record<string, unknown>;
  } catch {
    return { title: null, siteUrl: null, isValidFeed: false };
  }

  const readText = (val: unknown): string => {
    if (typeof val === "string") return stripHtmlTags(val);
    if (val && typeof val === "object" && "#text" in val) {
      const t = (val as { "#text"?: unknown })["#text"];
      return typeof t === "string" ? stripHtmlTags(t) : "";
    }
    return "";
  };

  // RSS 2.0
  const rss = doc.rss as { channel?: Record<string, unknown> } | undefined;
  if (rss?.channel) {
    const title = readText(rss.channel.title) || null;
    const link = readText(rss.channel.link) || null;
    return { title, siteUrl: link, isValidFeed: true };
  }

  // RSS 1.0 / RDF
  const rdf = doc["rdf:RDF"] as
    | { channel?: Record<string, unknown>; item?: unknown }
    | undefined;
  if (rdf && (rdf.channel || rdf.item)) {
    const title = rdf.channel ? readText(rdf.channel.title) || null : null;
    const link = rdf.channel ? readText(rdf.channel.link) || null : null;
    return { title, siteUrl: link, isValidFeed: true };
  }

  // Atom
  const feed = doc.feed as Record<string, unknown> | undefined;
  if (feed && ("entry" in feed || "title" in feed || "id" in feed)) {
    const title = readText(feed.title) || null;
    let siteUrl: string | null = null;
    const links = Array.isArray(feed.link) ? feed.link : feed.link ? [feed.link] : [];
    for (const l of links) {
      if (l && typeof l === "object") {
        const rec = l as Record<string, unknown>;
        const rel = rec["@_rel"];
        const href = rec["@_href"];
        if (typeof href === "string" && (!rel || rel === "alternate")) {
          siteUrl = href;
          break;
        }
      }
    }
    return { title, siteUrl: siteUrl ?? fallbackUrl, isValidFeed: true };
  }

  return { title: null, siteUrl: null, isValidFeed: false };
}

function looksLikeXmlFeed(body: string, contentType: string | null): boolean {
  const ct = (contentType ?? "").toLowerCase();
  if (
    ct.includes("rss") ||
    ct.includes("atom") ||
    ct.includes("xml")
  ) {
    return true;
  }
  const head = body.trimStart().slice(0, 400).toLowerCase();
  return (
    head.startsWith("<?xml") ||
    head.includes("<rss") ||
    head.includes("<feed") ||
    head.includes("<rdf:rdf")
  );
}

function buildDiscoveredDto(params: {
  xml: string;
  feedUrl: string;
  siteUrl: string;
  fallbackTitle?: string | null;
  isHatenaBlog: boolean;
  detectedPathLabel: string;
}): DiscoveredFeedDto | null {
  const meta = extractFeedTitleAndSiteUrl(params.xml, params.siteUrl);
  if (!meta.isValidFeed) return null;

  const parsedFeedUrl = new URL(params.feedUrl);
  const siteName =
    meta.title?.trim() ||
    params.fallbackTitle?.trim() ||
    parsedFeedUrl.hostname;

  const items = parseFeedXml(
    params.xml,
    "preview",
    {
      label: siteName,
      url: params.feedUrl,
      languageHint: params.isHatenaBlog ? "ja" : "en",
    },
    5,
  );

  const sampleText = [siteName, ...items.slice(0, 3).map((i) => i.title)].join(" ");
  const languageHint = detectLanguage(sampleText, params.isHatenaBlog ? "ja" : "en");

  const resolvedSiteUrl =
    (meta.siteUrl && normalizeArticleUrl(meta.siteUrl)) || params.siteUrl;

  return {
    siteName,
    feedUrl: params.feedUrl,
    siteUrl: resolvedSiteUrl,
    languageHint,
    isHatenaBlog: params.isHatenaBlog,
    detectedPathLabel: params.detectedPathLabel,
    previewArticles: items.slice(0, 3).map((item) => ({
      title: item.title,
      url: item.url,
      publishedAt: item.publishedAt,
    })),
  };
}

function extractAlternateFeedLinks(
  html: string,
  baseUrl: string,
): { pageTitle: string | null; links: string[] } {
  const { document } = parseHTML(html);
  const pageTitle = document.querySelector("title")?.textContent?.trim() || null;
  const linkEls = Array.from(document.querySelectorAll('link[rel~="alternate"]'));

  const links: string[] = [];
  for (const el of linkEls) {
    const type = (el.getAttribute("type") ?? "").toLowerCase();
    const href = el.getAttribute("href")?.trim();
    if (!href) continue;
    if (
      type.includes("rss") ||
      type.includes("atom") ||
      type.includes("xml")
    ) {
      try {
        const resolved = new URL(href, baseUrl).toString();
        assertSafePublicUrl(resolved);
        links.push(resolved);
      } catch {
        // skip unsafe or invalid link
      }
    }
  }

  return { pageTitle, links };
}

/**
 * Discover RSS / Atom feed URL from a blog homepage URL or direct feed URL.
 * Order:
 *  1. Direct RSS/Atom XML
 *  2. HTML <link rel="alternate" type="application/rss+xml|atom+xml">
 *  3. Hatena Blog prioritized paths (/rss, /feed)
 *  4. General personal blog fallbacks (/feed.xml, /atom.xml, /rss.xml, /index.xml, /feed, /rss)
 */
export async function discoverRssFeed(
  rawUrl: string,
  fetcher: typeof fetch = fetch,
): Promise<DiscoveredFeedDto> {
  const normalizedUrl = normalizeUserInputUrl(rawUrl);

  let initialRes: Response;
  let finalUrl: string;
  try {
    const fetched = await safePublicFetch(normalizedUrl.toString(), { fetcher });
    initialRes = fetched.response;
    finalUrl = fetched.finalUrl;
  } catch (err) {
    if (err instanceof UnsafeUrlError) throw err;
    throw new FeedDiscoveryError("サイトへ接続できませんでした。URL を確認してください");
  }

  if (!initialRes.ok) {
    throw new FeedDiscoveryError(
      `ページの取得に失敗しました (HTTP ${initialRes.status})`,
    );
  }

  const finalParsed = new URL(finalUrl);
  const body = await initialRes.text();
  const contentType = initialRes.headers.get("content-type");
  const hostIsHatena = isHatenaBlogHost(finalParsed.hostname);

  // Step 1: Direct RSS/Atom XML
  if (looksLikeXmlFeed(body, contentType)) {
    const direct = buildDiscoveredDto({
      xml: body,
      feedUrl: finalUrl,
      siteUrl: finalParsed.origin,
      isHatenaBlog: hostIsHatena,
      detectedPathLabel: finalParsed.pathname || "直接指定",
    });
    if (direct) return direct;
  }

  // Step 2: HTML <link rel="alternate">
  const { pageTitle, links: alternateLinks } = extractAlternateFeedLinks(
    body,
    finalUrl,
  );
  const isHatena = hostIsHatena || isHatenaBlogHtml(body);

  // Build prioritized candidate list
  const candidateUrls: Array<{ url: string; label: string }> = [];
  const seen = new Set<string>([finalUrl]);

  const addCandidate = (url: string, label: string) => {
    try {
      const safe = assertSafePublicUrl(url).toString();
      if (seen.has(safe)) return;
      seen.add(safe);
      candidateUrls.push({ url: safe, label });
    } catch {
      // ignore unsafe candidate
    }
  };

  for (const href of alternateLinks) {
    const p = new URL(href);
    addCandidate(href, p.pathname || "/rss");
  }

  // Step 3: Hatena Blog prioritized paths
  if (isHatena) {
    for (const path of HATENA_FEED_PATHS) {
      addCandidate(new URL(path, finalParsed.origin).toString(), path);
    }
  }

  // Step 4: General personal blog fallbacks
  for (const path of GENERAL_FEED_PATHS) {
    addCandidate(new URL(path, finalParsed.origin).toString(), path);
  }

  for (const candidate of candidateUrls) {
    try {
      const { response, finalUrl: resolvedFeedUrl } = await safePublicFetch(
        candidate.url,
        {
          fetcher,
          accept:
            "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5",
        },
      );
      if (!response.ok) continue;
      const text = await response.text();
      if (!looksLikeXmlFeed(text, response.headers.get("content-type"))) {
        continue;
      }
      const discovered = buildDiscoveredDto({
        xml: text,
        feedUrl: resolvedFeedUrl,
        siteUrl: finalUrl,
        fallbackTitle: pageTitle,
        isHatenaBlog: isHatena,
        detectedPathLabel: candidate.label,
      });
      if (discovered) return discovered;
    } catch {
      // try next candidate
    }
  }

  throw new FeedDiscoveryError(
    "RSS / Atom フィードを自動検出できませんでした。フィード URL を直接入力してみてください",
  );
}
