// /api/internal/tool-result projection extracted from server/index.ts.
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

import type { ToolResults } from "../tool-results.ts";
export interface InternalToolResultRouteDeps {
  toolResults: ToolResults;
  internalCapability: () => { botId: string; threadId: string };
}

export function createInternalToolResultRoutes(deps: InternalToolResultRouteDeps): RouteHandler {
  const { toolResults, internalCapability } = deps;
  return async (ctx: RouteContext) => {
    const { method, path, url, json: j, res } = ctx;
    if (method !== "GET" || path !== "/api/internal/tool-result") return PASS;
    const id = url.searchParams.get("id") ?? "";
    const offset = Number(url.searchParams.get("offset") ?? "0");
    if (!/^r-[0-9a-f-]{36}$/.test(id) || !Number.isSafeInteger(offset) || offset < 0) {
      return (j(res, 400, { error: "Expected a saved result id and a non-negative integer offset." }), undefined) as void;
    }
    const capability = internalCapability();
    const result = toolResults.read(capability, id, offset);
    return result ? (j(res, 200, result), undefined) as void : (j(res, 404, { error: "Saved result unavailable in this bot's conversation, expired, or offset out of range. Do not repeat an action to retrieve its output." }), undefined) as void;
  };
}