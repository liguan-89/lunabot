// /api/auth/logout projection extracted from server/index.ts.
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

export interface AuthLogoutRouteDeps {
  sessions: { revoke: (id: string) => void };
  clearSessionCookie: (name: string) => string;
  sessionCookie: string;
}

export function createAuthLogoutRoutes(deps: AuthLogoutRouteDeps): RouteHandler {
  const { sessions, clearSessionCookie, sessionCookie } = deps;
  return async (ctx: RouteContext) => {
    const { method, path, auth, json: j, res } = ctx;
    if (method !== "POST" || path !== "/api/auth/logout") return PASS;
    if (auth.kind === "session") sessions.revoke(auth.session.id);
    res.setHeader("set-cookie", clearSessionCookie(sessionCookie));
    return (j(res, 200, { ok: true }), undefined) as void;
  };
}