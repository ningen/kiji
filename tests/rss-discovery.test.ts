import { describe, expect, it } from "vitest";
import {
  assertSafePublicUrl,
  discoverRssFeed,
  FeedDiscoveryError,
  UnsafeUrlError,
} from "../src/features/collection/rss-discovery";

const SAMPLE_RSS_JA = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>とあるエンジニアの設計メモ</title>
    <link>https://example.hatenablog.com/</link>
    <item>
      <title>Cloudflare Workers と SQLite で個人ツールを作る話</title>
      <link>https://example.hatenablog.com/entry/2026/12/01</link>
      <pubDate>Tue, 01 Dec 2026 09:00:00 +0900</pubDate>
    </item>
    <item>
      <title>AI時代のコードレビューで見るべき3つの境界</title>
      <link>https://example.hatenablog.com/entry/2026/12/02</link>
      <pubDate>Wed, 02 Dec 2026 09:00:00 +0900</pubDate>
    </item>
  </channel>
</rss>`;

const SAMPLE_ATOM_EN = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Quiet Systems Blog</title>
  <link rel="alternate" href="https://quiet.example.dev/"/>
  <entry>
    <title>Fast SQLite snapshots on the edge</title>
    <link rel="alternate" href="https://quiet.example.dev/posts/sqlite-edge"/>
    <updated>2026-12-05T00:00:00Z</updated>
  </entry>
</feed>`;

describe("SSRF guard (assertSafePublicUrl)", () => {
  it("allows normal public HTTP(S) URLs", () => {
    expect(assertSafePublicUrl("https://example.hatenablog.com/rss").hostname).toBe(
      "example.hatenablog.com",
    );
    expect(assertSafePublicUrl("http://matklad.github.io/feed.xml").hostname).toBe(
      "matklad.github.io",
    );
  });

  it("rejects non-HTTP(S), credentials, localhost, private and link-local IPs", () => {
    const blocked = [
      "file:///etc/passwd",
      "javascript:alert(1)",
      "ftp://example.com/rss",
      "https://user:pass@example.com/rss",
      "http://localhost:3000/rss",
      "http://sub.localhost/rss",
      "http://127.0.0.1/rss",
      "http://10.0.0.5/rss",
      "http://172.16.0.1/rss",
      "http://192.168.1.10/rss",
      "http://169.254.169.254/latest/meta-data/",
      "http://[::1]/rss",
      "http://[fe80::1]/rss",
      "http://[fc00::1]/rss",
      "http://2130706433/rss",
      "http://0x7f000001/rss",
      "http://metadata.google.internal/",
    ];

    for (const url of blocked) {
      expect(() => assertSafePublicUrl(url), `should block ${url}`).toThrow(
        UnsafeUrlError,
      );
    }
  });

  it("rejects redirects to private/loopback addresses", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(null, {
        status: 302,
        headers: { Location: "http://127.0.0.1:8080/internal" },
      });

    await expect(
      discoverRssFeed("https://blog.example.com", mockFetch),
    ).rejects.toThrow(UnsafeUrlError);
  });
});

describe("RSS auto-discovery (discoverRssFeed)", () => {
  it("1. accepts a direct RSS/Atom XML URL", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(SAMPLE_ATOM_EN, {
        status: 200,
        headers: { "Content-Type": "application/atom+xml" },
      });

    const result = await discoverRssFeed(
      "https://quiet.example.dev/atom.xml",
      mockFetch,
    );
    expect(result.siteName).toBe("Quiet Systems Blog");
    expect(result.feedUrl).toBe("https://quiet.example.dev/atom.xml");
    expect(result.languageHint).toBe("en");
    expect(result.previewArticles).toHaveLength(1);
  });

  it("2. discovers feed via HTML <link rel='alternate'>", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === "https://quiet.example.dev/") {
        return new Response(
          `<html><head><title>Quiet Blog</title><link rel="alternate" type="application/atom+xml" href="/custom-atom.xml"></head><body>Hi</body></html>`,
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }
      if (url === "https://quiet.example.dev/custom-atom.xml") {
        return new Response(SAMPLE_ATOM_EN, {
          status: 200,
          headers: { "Content-Type": "application/atom+xml" },
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    const result = await discoverRssFeed("https://quiet.example.dev/", mockFetch);
    expect(result.feedUrl).toBe("https://quiet.example.dev/custom-atom.xml");
    expect(result.detectedPathLabel).toBe("/custom-atom.xml");
  });

  it("3. prioritizes /rss for Hatena Blog hosts", async () => {
    const requested: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      requested.push(url);
      if (url === "https://example.hatenablog.com/") {
        return new Response(`<html><head><title>Hatena</title></head></html>`, {
          status: 200,
          headers: { "Content-Type": "text/html" },
        });
      }
      if (url === "https://example.hatenablog.com/rss") {
        return new Response(SAMPLE_RSS_JA, {
          status: 200,
          headers: { "Content-Type": "application/rss+xml" },
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    const result = await discoverRssFeed(
      "https://example.hatenablog.com",
      mockFetch,
    );
    expect(result.isHatenaBlog).toBe(true);
    expect(result.feedUrl).toBe("https://example.hatenablog.com/rss");
    expect(result.languageHint).toBe("ja");
    expect(result.previewArticles).toHaveLength(2);
    expect(requested[1]).toBe("https://example.hatenablog.com/rss");
  });

  it("4. falls back to /feed.xml for general personal blogs", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === "https://personal.example.io/") {
        return new Response(`<html><head><title>My Site</title></head></html>`, {
          status: 200,
          headers: { "Content-Type": "text/html" },
        });
      }
      if (url === "https://personal.example.io/feed.xml") {
        return new Response(SAMPLE_ATOM_EN, {
          status: 200,
          headers: { "Content-Type": "application/xml" },
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    const result = await discoverRssFeed("https://personal.example.io/", mockFetch);
    expect(result.feedUrl).toBe("https://personal.example.io/feed.xml");
    expect(result.detectedPathLabel).toBe("/feed.xml");
  });

  it("throws FeedDiscoveryError when no feed can be detected", async () => {
    const mockFetch: typeof fetch = async (input) => {
      if (String(input) === "https://nofeed.example.com/") {
        return new Response("<html><body>No feed here</body></html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    await expect(
      discoverRssFeed("https://nofeed.example.com/", mockFetch),
    ).rejects.toThrow(FeedDiscoveryError);
  });
});
