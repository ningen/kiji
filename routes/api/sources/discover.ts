import { defineHandler } from "void";
import { z } from "zod";
import {
  discoverRssFeed,
  FeedDiscoveryError,
  UnsafeUrlError,
} from "../../../src/features/collection/rss-discovery";

const discoverSchema = z.object({
  url: z.string().trim().min(1).max(1000),
});

export const POST = defineHandler(async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = discoverSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "有効な URL を入力してください" }, 400);
  }

  try {
    const discovered = await discoverRssFeed(parsed.data.url);
    return discovered;
  } catch (err) {
    if (err instanceof UnsafeUrlError) {
      return c.json({ error: err.message }, 400);
    }
    if (err instanceof FeedDiscoveryError) {
      return c.json({ error: err.message }, 422);
    }
    return c.json({ error: "RSS フィードの検出に失敗しました" }, 500);
  }
});
