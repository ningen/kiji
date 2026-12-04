import { describe, expect, it } from "vitest";
import { extractArticleContent } from "../src/features/reader/extractor";

describe("3-stage Reader extractor", () => {
  it("Stage 1: prefers substantial RSS content:encoded and sanitizes scripts", async () => {
    const rssHtml = `
      <article>
        <h2>Architecture Overview</h2>
        <script>alert('xss')</script>
        <p>${"Cloudflare D1 batches reduce round-trip latency across edge locations. ".repeat(8)}</p>
        <pre><code class="language-ts">await db.batch([stmt1, stmt2]);</code></pre>
      </article>
    `;

    const result = await extractArticleContent({
      url: "https://blog.cloudflare.com/d1-batch",
      rssContentHtml: rssHtml,
      fetcher: async () => {
        throw new Error("Should not fetch network when RSS content is complete");
      },
    });

    expect(result.status).toBe("extracted");
    expect(result.contentHtml).not.toContain("<script>");
    expect(result.contentHtml).toContain("language-ts");
    expect(result.contentText).toContain("Cloudflare D1 batches");
  });

  it("Stage 2: fetches HTML and extracts main article via linkedom + Readability", async () => {
    const pageHtml = `<!DOCTYPE html>
      <html>
        <head><title>Idempotency Keys</title></head>
        <body>
          <nav>Home | Pricing | Login</nav>
          <main>
            <article>
              <h1>Idempotency Keys in Practice</h1>
              <p>${"Designing reliable payment and webhook handlers requires strict idempotency boundaries and atomic state transitions. ".repeat(6)}</p>
              <p>${"Store in_progress and completed states in the database so concurrent retries never double-charge. ".repeat(5)}</p>
            </article>
          </main>
          <footer>Copyright 2026</footer>
        </body>
      </html>`;

    const mockFetch: typeof fetch = async () =>
      new Response(pageHtml, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });

    const result = await extractArticleContent({
      url: "https://example.com/idempotency",
      rssContentHtml: null,
      fetcher: mockFetch,
    });

    expect(result.status).toBe("extracted");
    expect(result.contentHtml).toContain("idempotency boundaries");
    expect(result.contentHtml).not.toContain("Pricing | Login");
  });

  it("Stage 3: gracefully falls back on HTTP 403 / paywall without throwing", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response("Forbidden", { status: 403 });

    const result = await extractArticleContent({
      url: "https://paywalled.example.com/article",
      rssContentHtml: null,
      fetcher: mockFetch,
    });

    expect(result).toEqual({
      status: "fallback",
      contentHtml: null,
      contentText: null,
    });
  });
});
