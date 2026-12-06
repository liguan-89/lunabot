// /api/internal/session-read projection extracted from server/index.ts.
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

import type { BotRecord } from "../store.ts";
export interface InternalSessionReadRouteDeps {
  store: { bot: (id: string) => BotRecord | null | undefined; groupByThread: (threadId: string) => unknown; taskByThread: (botId: string, threadId: string) => { title?: string } | null | undefined };
  internalCapability: () => { botId: string; threadId: string; generation: string } | null;
  connectorThread: (botId: string, threadId: string) => unknown;
  recallThreads: (from: BotRecord, capability: { botId: string; threadId: string; generation: string }) => { ownThreads: string[]; roomByThread: Map<string, unknown> };
  readMessageText: (threadId: string, messageId: string) => { text: string; [k: string]: unknown } | null;
  discloseRecall: (from: BotRecord, fromThreadId: string, threadIds: readonly string[]) => void;
  SESSION_READ_MAX_CHARS: number;
}

export function createInternalSessionReadRoutes(deps: InternalSessionReadRouteDeps): RouteHandler {
  const { store, internalCapability, connectorThread, recallThreads, readMessageText, discloseRecall, SESSION_READ_MAX_CHARS } = deps;
  return async (ctx: RouteContext) => {
    const { method, path, url, json: j, res } = ctx;
    if (method !== "GET" || path !== "/api/internal/session-read") return PASS;
    const fromBotId = String(url.searchParams.get("fromBotId") ?? "");
    const from = store.bot(fromBotId);
    if (!from) return (j(res, 403, { error: "unknown sender" }), undefined) as void;
    const capability = internalCapability();
    if (!capability) return PASS;
    const fromThreadId = capability.threadId;
    if (!connectorThread(from.id, fromThreadId)) return (j(res, 403, { error: "source conversation does not belong to sender" }), undefined) as void;
    const threadId = String(url.searchParams.get("threadId") ?? "").trim();
    const messageId = String(url.searchParams.get("messageId") ?? "").trim();
    if (!threadId || !messageId) return (j(res, 400, { error: "threadId and messageId are required" }), undefined) as void;
    const recall = recallThreads(from, capability);
    const own = recall.ownThreads.includes(threadId);
    const message = own ? readMessageText(threadId, messageId) : null;
    if (!message) return (j(res, 404, { error: "no such message in your conversations" }), undefined) as void;
    const readInRoom = Boolean(store.groupByThread(fromThreadId));
    const readCrossed = readInRoom && threadId !== fromThreadId && !recall.roomByThread.has(threadId);
    if (readCrossed) discloseRecall(from, fromThreadId, [threadId]);
    return (j(res, 200, {
      ...message,
      crossed: readCrossed,
      text: message.text.length > SESSION_READ_MAX_CHARS ? `${message.text.slice(0, SESSION_READ_MAX_CHARS)}…` : message.text,
      task: store.taskByThread(from.id, threadId)?.title,
    }), undefined) as void;
  };
}