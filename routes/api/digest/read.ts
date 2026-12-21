import { defineHandler } from "void";
import { z } from "zod";
import { ensureSeeded } from "../../../src/server/bootstrap";
import { setDigestReadState } from "../../../src/features/digest/queries";

const bodySchema = z.object({
  articleIds: z.array(z.string().min(1)).min(1).max(60),
  read: z.boolean(),
});

export const POST = defineHandler(async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: "Invalid read state payload" }, 400);
  }

  await ensureSeeded();
  const updatedCount = await setDigestReadState(parsed.data);
  return { ok: true, updatedCount };
});
