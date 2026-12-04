import { describe, expect, it } from "vitest";
import {
  detectLanguage,
  normalizeArticleUrl,
  parseFeedXml,
} from "../src/features/collection/fetchers";

describe("collection fetchers & feed parser", () => {
  it("strips tracking parameters from article URLs", () => {
    expect(
      normalizeArticleUrl(
        "https://blog.cloudflare.com/d1-architecture?utm_source=rss&utm_medium=feed&id=42#top",
      ),
    ).toBe("https://blog.cloudflare.com/d1-architecture?id=42");
    expect(normalizeArticleUrl("javascript:alert(1)")).toBeNull();
  });

  it("detects Japanese vs English text accurately", () => {
    expect(detectLanguage("SQLite を分散エッジで安全に扱う設計", "en")).toBe(
      "ja",
    );
    expect(detectLanguage("Designing quiet UI systems for tools", "en")).toBe(
      "en",
    );
  });

  it("parses RSS 2.0 with content:encoded full body", () => {
    const longBody = `<p>${"Distributed SQLite internals on Cloudflare Workers. ".repeat(15)}</p>`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
        <channel>
          <item>
            <title>D1 Read Replicas</title>
            <link>https://blog.cloudflare.com/d1-replicas?utm_source=rss</link>
            <description>Short summary</description>
            <content:encoded><![CDATA[${longBody}]]></content:encoded>
            <pubDate>Thu, 04 Dec 2026 01:00:00 GMT</pubDate>
          </item>
        </channel>
      </rss>`;

    const items = parseFeedXml(xml, "official_infra", {
      label: "Cloudflare Blog",
      url: "https://blog.cloudflare.com/rss/",
      languageHint: "en",
    });

    expect(items).toHaveLength(1);
    expect(items[0]?.url).toBe("https://blog.cloudflare.com/d1-replicas");
    expect(items[0]?.sourceName).toBe("Cloudflare Blog");
    expect(items[0]?.rssContentHtml).toContain("Distributed SQLite");
    expect(items[0]?.language).toBe("en");
  });

  it("parses Atom feeds", () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title>Quiet interfaces</title>
          <link rel="alternate" href="https://linear.app/blog/quiet-ui"/>
          <summary>How we remove visual noise from dense tools.</summary>
          <updated>2026-12-04T00:00:00Z</updated>
        </entry>
      </feed>`;

    const items = parseFeedXml(xml, "official_design", {
      label: "Linear Blog",
      url: "https://linear.app/rss.xml",
      languageHint: "en",
    });

    expect(items).toHaveLength(1);
    expect(items[0]?.url).toBe("https://linear.app/blog/quiet-ui");
    expect(items[0]?.title).toBe("Quiet interfaces");
  });
});
