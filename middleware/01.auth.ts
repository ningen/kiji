import { defineMiddleware } from "void";
import { env } from "void/env";
import {
  authenticateRequest,
  type AuthContext,
} from "../src/features/auth/access";

declare module "void" {
  interface CloudContextVariables {
    auth: AuthContext;
  }
}

export default defineMiddleware(async (c, next) => {
  if (!c.req.path.startsWith("/api/")) {
    await next();
    return;
  }

  const auth = await authenticateRequest(c.req.raw, {
    teamDomain: env.CF_ACCESS_TEAM_DOMAIN,
    aud: env.CF_ACCESS_AUD,
    allowDevAuth: env.ALLOW_DEV_AUTH,
  });

  if (!auth) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  c.set("auth", auth);
  await next();
});
