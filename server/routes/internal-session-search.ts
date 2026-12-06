// /api/internal/session-search projection extracted from server/index.ts.
import type { BotRecord } from "../store.ts";
import type { RecallHit, RecallRange } from "../message-db.ts";
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

export interface InternalSessionSearchRouteDeps {
  store: {
    bot: (id: string) => BotRecord | null | undefined;
    groupByThread: (threadId: string) => { dm?: boolean; memberIds: string[]; name: string; tasks?: Array<{ threadId: string; title?: string }> } | null | undefined;
    taskByThread: (botId: string, threadId: string) => { title?: string } | null | undefined;
  };
  internalCapability: () => { botId: string; threadId: string; generation: string } | null;
  connectorThread: (botId: string, threadId: string) => unknown;
  recallThreads: (from: BotRecord, capability: { botId: string; threadId: string; generation: string }) => { ownThreads: string[]; roomByThread: Map<string, unknown> };
  teamHost: { memoryIds: (botId: string, threadId: string) => string[] };
  searchMemoryFiles: (id: string, q: string, limit: number) => unknown[];
  teamMemory: { search: (section: string | undefined, q: string, limit: number, range: RecallRange | undefined) => unknown };
  recallMessages: (q: string, threads: readonly string[], limit: number, range: RecallRange | undefined) => RecallHit[];
  recentMessages: (threads: readonly string[], range: RecallRange, limit: number) => RecallHit[];
  parseSince: (s: string, now: number) => number | null;
  parseUntil: (s: string, now: number) => number | null;
  discloseRecall: (from: BotRecord, fromThreadId: string, threadIds: readonly string[]) => void;
  SESSION_READ_MAX_CHARS?: number;
}

export function createInternalSessionSearchRoutes(deps: InternalSessionSearchRouteDeps): RouteHandler {
  const { store, internalCapability, connectorThread, recallThreads, teamHost, searchMemoryFiles, teamMemory, recallMessages, recentMessages, parseSince, parseUntil, discloseRecall } = deps;
  return async (ctx: RouteContext) => {
    const { method, path, url, json: j, res } = ctx;
    if (method !== "GET" || path !== "/api/internal/session-search") return PASS;
    const fromBotId = String(url.searchParams.get("fromBotId") ?? "");
    const from = store.bot(fromBotId);
    if (!from) return (j(res, 403, { error: "unknown sender" }), undefined) as void;
    const capability = internalCapability();
    if (!capability) return PASS;
    const fromThreadId = capability.threadId;
    if (!connectorThread(from.id, fromThreadId)) return (j(res, 403, { error: "source conversation does not belong to sender" }), undefined) as void;
    const q = String(url.searchParams.get("q") ?? "").trim();
    const now = Date.now();
    const sinceRaw = url.searchParams.get("since");
    const untilRaw = url.searchParams.get("until");
    const since = sinceRaw ? parseSince(sinceRaw, now) : null;
    const until = untilRaw ? parseUntil(untilRaw, now) : null;
    if (sinceRaw && since === null) return (j(res, 400, { error: "since must be a date, or a span like 24h, 3d, today, yesterday" }), undefined) as void;
    if (untilRaw && until === null) return (j(res, 400, { error: "until must be a date, or a span like 24h, 3d, today, yesterday" }), undefined) as void;
    if (!q && since === null) return (j(res, 400, { error: "q or since is required" }), undefined) as void;
    const range = since !== null || until !== null ? { ...(since !== null ? { since } : {}), ...(until !== null ? { until } : {}) } : undefined;
    const rawLimit = Number(url.searchParams.get("limit"));
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.trunc(rawLimit), 25) : 12;
    const scope = url.searchParams.get("scope") ?? "all";
    if (scope !== "all" && scope !== "conversations" && scope !== "memory" && scope !== "team") return (j(res, 400, { error: "scope must be all, conversations, memory, or team" }), undefined) as void;
    const memoryHits = scope === "conversations" || scope === "team" || !q || from.memoryEnabled === false ? [] : teamHost.memoryIds(from.id, fromThreadId).flatMap((id) => searchMemoryFiles(id, q, limit)).slice(0, limit);
    if (scope === "memory" || scope === "team") return (j(res, 200, { hits: [], memoryHits, teamHits: scope === "team" ? teamMemory.search(from.section, q, limit, range) : [] }), undefined) as void;
    const recall = recallThreads(from, capability);
    const inRoom = Boolean(store.groupByThread(fromThreadId));
    const found = q ? recallMessages(q, recall.ownThreads, limit, range) : recentMessages(recall.ownThreads, range ?? {}, limit);
    const hits = found.map((hit) => {
      const room = recall.roomByThread.get(hit.threadId);
      return {
        ...hit,
        task: room ? (room as { tasks?: Array<{ threadId: string; title?: string }> }).tasks?.find((task) => task.threadId === hit.threadId)?.title : store.taskByThread(from.id, hit.threadId)?.title,
        ...(room ? { room: (room as { name: string }).name } : {}),
        current: hit.threadId === fromThreadId,
        crossed: inRoom && !room && hit.threadId !== fromThreadId,
      };
    });
    if (inRoom) discloseRecall(from, fromThreadId, hits.filter((hit) => hit.crossed).map((hit) => hit.threadId));
    return (j(res, 200, { hits, memoryHits, teamHits: scope === "conversations" ? [] : teamMemory.search(from.section, q, limit, range) }), undefined) as void;
  };
}