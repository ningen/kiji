import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import { stripHtmlTags } from "../collection/fetchers";
import { sanitizeReaderHtml } from "./sanitize";

export interface ExtractedContentResult {
  status: "extracted" | "fallback";
  contentHtml: string | null;
  contentText: string | null;
}

const MIN_READABLE_TEXT_LENGTH = 260;
const FETCH_TIMEOUT_MS = 9_000;

/**
 * 3-stage article content extractor:
 *  1. Prefer full RSS content (<content:encoded>) if substantial.
 *  2. Fetch article URL and extract with linkedom + @mozilla/readability.
 *  3. Gracefully fall back (paywall / JS-only / bot-protected) without throwing.
 */
export async function extractArticleContent(params: {
  url: string;
  rssContentHtml?: string | null;
  fetcher?: typeof fetch;
}): Promise<ExtractedContentResult> {
  // Stage 1: RSS full content
  if (params.rssContentHtml) {
    const cleanRss = sanitizeReaderHtml(params.rssContentHtml, params.url);
    const plain = stripHtmlTags(cleanRss);
    if (plain.length >= MIN_READABLE_TEXT_LENGTH) {
      return {
        status: "extracted",
        contentHtml: cleanRss,
        contentText: plain,
      };
    }
  }

  // Stage 2: Fetch + Readability
  const fetcher = params.fetcher ?? fetch;
  try {
    const response = await fetcher(params.url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; kiji-reader/1.0; +https://kiji.nngn.dev)",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (!response.ok) {
      return { status: "fallback", contentHtml: null, contentText: null };
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("xml")) {
      return { status: "fallback", contentHtml: null, contentText: null };
    }

    const rawHtml = await response.text();
    if (!rawHtml || rawHtml.length < 200) {
      return { status: "fallback", contentHtml: null, contentText: null };
    }

    const { document } = parseHTML(rawHtml);
    const reader = new Readability(document as unknown as Document);
    const parsed = reader.parse();

    if (!parsed?.content) {
      return { status: "fallback", contentHtml: null, contentText: null };
    }

    const sanitized = sanitizeReaderHtml(parsed.content, params.url);
    const plain = stripHtmlTags(sanitized);

    if (plain.length < MIN_READABLE_TEXT_LENGTH) {
      return { status: "fallback", contentHtml: null, contentText: null };
    }

    return {
      status: "extracted",
      contentHtml: sanitized,
      contentText: plain,
    };
  } catch {
    // Stage 3: Graceful fallback
    return { status: "fallback", contentHtml: null, contentText: null };
  }
}
