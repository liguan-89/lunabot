// /api/auth/stream-ticket projection extracted from server/index.ts.
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

export interface AuthStreamTicketRouteDeps {
  sessions: { issueStreamTicket: (id: string) => unknown };
}

export function createAuthStreamTicketRoutes(deps: AuthStreamTicketRouteDeps): RouteHandler {
  const { sessions } = deps;
  return async (ctx: RouteContext) => {
    const { method, path, auth, json: j, res } = ctx;
    if (method !== "POST" || path !== "/api/auth/stream-ticket") return PASS;
    if (auth.kind === "loopback") return (j(res, 200, { ticket: null, reason: "loopback needs no ticket" }), undefined) as void;
    return (j(res, 200, sessions.issueStreamTicket(auth.session.id)), undefined) as void;
  };
}