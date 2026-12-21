import { defineHandler } from "void";
import { ensureSeeded } from "../../src/server/bootstrap";
import { getTodayDigestResponse } from "../../src/features/digest/queries";
import type { DigestResponseDto } from "../../src/shared/digest";

export const GET = defineHandler(async (): Promise<DigestResponseDto> => {
  await ensureSeeded();
  return getTodayDigestResponse();
});
