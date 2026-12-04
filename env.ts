import { boolean, defineEnv, string } from "void/env";

export default defineEnv({
  GEMINI_API_KEY: string().optional(),
  CF_ACCESS_TEAM_DOMAIN: string().optional(),
  CF_ACCESS_AUD: string().optional(),
  ALLOW_DEV_AUTH: boolean().optional(),
});
