import { defineHandler } from "void";
import { db, eq } from "void/db";
import { env } from "void/env";
import { z } from "zod";
import * as schema from "../../../db/schema";
import { runSingleSourceFetch } from "../../../src/features/collection/pipeline";
import {
  assertSafePublicUrl,
  UnsafeUrlError,
} from "../../../src/features/collection/rss-discovery";
import {
  ensureSeeded,
  getSourcesList,
  mapSourceRowToDto,
} from "../../../src/server/bootstrap";

const createSourceSchema = z.object({
  name: z.string().trim().min(1).max(100),
  feedUrl: z.string().trim().min(1).max(1000),
  siteUrl: z.string().trim().max(1000).optional().nullable(),
  deliveryMode: z.enum(["always", "curated"]).default("always"),
  languageHint: z.enum(["ja", "en", "auto"]).default("auto"),
});

async function makeCustomSourceId(feedUrl: string): Promise<string> {
  const bytes = new TextEncoder().encode(feedUrl.toLowerCase());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 6)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `custom_${hex}`;
}

export const GET = defineHandler(async () => {
  const sources = await getSourcesList();
  return { sources };
});

export const POST = defineHandler(async (c) => {
  await ensureSeeded();

  const body = await c.req.json().catch(() => null);
  const parsed = createSourceSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "入力内容を確認してください" }, 400);
  }

  let safeFeedUrl: string;
  let safeSiteUrl: string | null = null;
  try {
    safeFeedUrl = assertSafePublicUrl(parsed.data.feedUrl).toString();
    if (parsed.data.siteUrl && parsed.data.siteUrl.trim()) {
      safeSiteUrl = assertSafePublicUrl(parsed.data.siteUrl).toString();
    } else {
      safeSiteUrl = new URL(safeFeedUrl).origin;
    }
  } catch (err) {
    return c.json(
      {
        error:
          err instanceof UnsafeUrlError
            ? err.message
            : "有効な URL を指定してください",
      },
      400,
    );
  }

  const existingAll = await db.select().from(schema.sources);
  const duplicate = existingAll.find(
    (s) => s.feedUrl && s.feedUrl.toLowerCase() === safeFeedUrl.toLowerCase(),
  );
  if (duplicate) {
    return c.json({ error: "このフィードはすでに登録されています" }, 409);
  }

  const id = await makeCustomSourceId(safeFeedUrl);
  const maxOrder = existingAll.reduce(
    (max, s) => Math.max(max, s.sortOrder),
    10,
  );

  await db.insert(schema.sources).values({
    id,
    name: parsed.data.name,
    kind: "RSS",
    enabled: 1,
    weight: 0,
    sortOrder: maxOrder + 1,
    isCustom: 1,
    feedUrl: safeFeedUrl,
    siteUrl: safeSiteUrl,
    iconUrl: null,
    deliveryMode: parsed.data.deliveryMode,
    languageHint: parsed.data.languageHint,
    lastFetchedAt: null,
    lastError: null,
    etag: null,
  });

  const createdRows = await db
    .select()
    .from(schema.sources)
    .where(eq(schema.sources.id, id))
    .limit(1);
  const createdSource = mapSourceRowToDto(createdRows[0]!);

  // Immediately fetch initial articles from the newly subscribed blog
  let fetchResult: { insertedCount: number; error: string | null } = {
    insertedCount: 0,
    error: null,
  };
  try {
    fetchResult = await runSingleSourceFetch({
      source: createdSource,
      geminiApiKey: env.GEMINI_API_KEY,
    });
  } catch {
    // Non-fatal: source is already saved
  }

  const sources = await getSourcesList();
  const updatedSource = sources.find((s) => s.id === id) ?? createdSource;

  return {
    source: updatedSource,
    sources,
    insertedCount: fetchResult.insertedCount,
  };
});
