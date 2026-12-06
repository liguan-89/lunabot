// /api/internal/rooms projection extracted from server/index.ts.
import type { BotRecord } from "../store.ts";
import type { GroupRecord } from "../store.ts";
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

export interface InternalRoomsRouteDeps {
  store: {
    groups: Array<{ id: string; dm?: boolean; memberIds: string[]; name: string; threadId: string }>;
    bot: (id: string) => { name: string } | null | undefined;
  };
  internalSender: () => BotRecord;
  internalCapability: () => { threadId: string } | null;
  connectorThread: (botId: string, threadId: string) => unknown;
  roomPostEligibility: (bot: BotRecord, group: GroupRecord, fromThreadId: string) => { ok: boolean; error?: string };
}

export function createInternalRoomsRoutes(deps: InternalRoomsRouteDeps): RouteHandler {
  const { store, internalSender, internalCapability, connectorThread, roomPostEligibility } = deps;
  return async (ctx: RouteContext) => {
    const { method, path, json: j, res } = ctx;
    if (method !== "GET" || path !== "/api/internal/rooms") return PASS;
    const capability = internalCapability();
    if (!capability) return PASS;
    const from = internalSender();
    const fromThreadId = capability.threadId;
    if (!connectorThread(from.id, fromThreadId)) return (j(res, 403, { error: "source conversation does not belong to sender" }), undefined) as void;
    const rooms: Array<{ id: string; name: string; members: string[] }> = [];
    const unpostable: Array<{ name: string; reason: string }> = [];
    for (const group of store.groups) {
      if (group.dm || !group.memberIds.includes(from.id)) continue;
      const eligibility = roomPostEligibility(from, group as GroupRecord, fromThreadId);
      if (!eligibility.ok) {
        unpostable.push({ name: group.name, reason: eligibility.error ?? "" });
        continue;
      }
      rooms.push({
        id: group.id,
        name: group.name,
        members: group.memberIds
          .map((id) => store.bot(id))
          .filter((member): member is { name: string } => Boolean(member))
          .map((member) => member.name),
      });
    }
    return (j(res, 200, { rooms: rooms.slice(0, 50), unpostable: unpostable.slice(0, 50) }), undefined) as void;
  };
}