// /api/internal/room-targets projection extracted from server/index.ts.
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

export interface InternalRoomTargetsRouteDeps {
  store: {
    bots: unknown[];
    groupByThread: (threadId: string) => { id: string; dm?: boolean; memberIds: string[]; name: string; cwd?: string } | null | undefined;
    groups: Array<{ id: string; dm?: boolean; memberIds: string[]; name: string; cwd?: string; threadId: string }>;
    bot: (id: string) => { id: string; name: string; title?: string; busy?: boolean; section?: string } | null | undefined;
  };
  internalSender: () => { id: string };
  internalCapability: () => { threadId: string } | null;
  roomHandoffProblem: unknown;
  personalReach: unknown;
}

export function createInternalRoomTargetsRoutes(deps: InternalRoomTargetsRouteDeps): RouteHandler {
  const { store, internalSender, internalCapability, roomHandoffProblem, personalReach } = deps;
  return async (ctx: RouteContext) => {
    const { method, path, json: j, res } = ctx;
    if (method !== "GET" || path !== "/api/internal/room-targets") return PASS;
    const capability = internalCapability();
    if (!capability) return PASS;
    const from = internalSender();
    const fromThreadId = capability.threadId;
    const source = store.groupByThread(fromThreadId);
    if (source && (source.dm || !source.memberIds.includes(from.id))) {
      return (j(res, 403, { error: "Coordination needs a room you are a member of, or your own conversation." }), undefined) as void;
    }
    const address = { groupId: source?.id, threadId: fromThreadId, botId: from.id };
    const problem = (roomHandoffProblem as (node: unknown, parent?: unknown) => string | undefined)(address);
    if (problem) return (j(res, 403, { error: problem }), undefined) as void;
    const rooms = store.groups.filter((g) => !g.dm).map((g) => ({
      id: g.id, name: g.name, workingFolder: g.cwd || null,
      members: g.memberIds.map((id) => store.bot(id)).filter((b) => b && b.id !== from.id &&
        !(roomHandoffProblem as (node: unknown, parent?: unknown) => string | undefined)({ groupId: g.id, threadId: g.id === source?.id ? address.threadId : g.threadId, botId: b.id }, address))
        .map((b) => ({ id: b!.id, name: b!.name, title: b!.title, busy: b!.busy })),
    })).filter((g) => g.members.length);
    return (j(res, 200, {
      currentRoom: source ? { id: source.id, name: source.name, workingFolder: source.cwd || null } : null,
      bots: (personalReach as { peers: (bots: unknown[], from: unknown, threadId: string) => Array<{ id: string; name: string; title?: string; section?: string; busy?: boolean }> }).peers(store.bots, from, fromThreadId).map((bot) => ({ id: bot.id, name: bot.name, title: bot.title, section: bot.section, busy: bot.busy })),
      rooms,
      note: "Each bot uses its own environment and permissions. Files are not transferred: pass absolute paths only when accessible to the recipient, otherwise pass the content.",
    }), undefined) as void;
  };
}