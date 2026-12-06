// /api/internal/agents projection extracted from server/index.ts.
import type { PeerStatus } from "../peer-roster.ts";
import type { BotActivity } from "../store.ts";
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

export interface InternalAgentsRouteDeps {
  store: unknown;
  personalReach: unknown;
  peerStatus: (activity: BotActivity | undefined, busy: boolean | undefined) => PeerStatus;
  peerStatusWords: (status: PeerStatus) => string;
  internalSender: () => unknown;
  internalCapability: () => { threadId: string; skillAuthoring?: boolean } | null;
  connectorThread: (botId: string, threadId: string) => unknown;
}

export function createInternalAgentsRoutes(deps: InternalAgentsRouteDeps): RouteHandler {
  const { store, personalReach, peerStatus, peerStatusWords, internalSender, internalCapability, connectorThread } = deps;
  return async (ctx: RouteContext) => {
    const { method, path, json: j, res } = ctx;
    if (method !== "GET" || path !== "/api/internal/agents") return PASS;
    const capability = internalCapability();
    if (!capability) return PASS;
    const sender = internalSender() as { id: string };
    if (!connectorThread(sender.id, capability.threadId)) return (j(res, 403, { error: "source conversation does not belong to sender" }), undefined) as void;
    const storeBots = (store as { bots: unknown[] }).bots;
    const peers = (personalReach as { peers: (bots: unknown[], from: unknown, threadId: string) => unknown[] }).peers;
    const bots = peers(storeBots, sender, capability.threadId).map((b) => {
      const r = b as { id: string; name: string; section?: string; modelSelection?: { model?: string }; busy?: boolean; activity?: unknown; title?: string; description?: string };
      const status = peerStatus(r.activity as BotActivity | undefined, r.busy);
      return {
        id: r.id,
        name: r.name,
        section: r.section?.trim() || "",
        model: r.modelSelection?.model,
        busy: !!r.busy,
        status,
        statusText: peerStatusWords(status),
        title: r.title || undefined,
        description: r.description || undefined,
      };
    });
    return (j(res, 200, { bots }), undefined) as void;
  };
}