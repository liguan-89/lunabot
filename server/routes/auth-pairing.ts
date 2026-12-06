// /api/auth/pairing projection extracted from server/index.ts.
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

export interface AuthPairingRouteDeps {
  sessions: { openPairings: () => unknown };
  publicUrl: () => string | null;
  phoneRelay: () => { status: () => unknown } | null;
}

export function createAuthPairingRoutes(deps: AuthPairingRouteDeps): RouteHandler {
  const { sessions, publicUrl, phoneRelay } = deps;
  return async (ctx: RouteContext) => {
    const { method, path, json: j, res } = ctx;
    if (method !== "GET" || path !== "/api/auth/pairing") return PASS;
    const relay = phoneRelay();
    return (j(res, 200, { pairings: sessions.openPairings(), publicUrl: publicUrl(), ...(relay ? { relay: relay.status() } : {}) }), undefined) as void;
  };
}