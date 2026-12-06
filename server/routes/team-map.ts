// /api/team-map projection extracted from server/index.ts.
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

export interface TeamMapRouteDeps {
  store: {
    bots: Array<{ id: string; hidden?: boolean }>;
    groups: Array<{ id: string; dm?: boolean; memberIds: string[]; threadId: string; createdAt: number }>;
  };
  coordinator: { liveEdges: () => Array<{ state: string; sourceBotId: string; targetBotId: string; groupId?: string }> };
  lastRowAt: (threadId: string) => number | undefined;
  visibleFor: (auth: unknown) => { bot: (id: string) => boolean; group: (id: string) => boolean };
}

export function createTeamMapRoutes(deps: TeamMapRouteDeps): RouteHandler {
  const { store, coordinator, lastRowAt, visibleFor } = deps;
  return async (ctx: RouteContext) => {
    const { method, path, json: j, res, auth } = ctx;
    if (method !== "GET" || path !== "/api/team-map") return PASS;
    const visible = visibleFor(auth);
    const mapped = new Set(store.bots.filter((bot) => !bot.hidden && visible.bot(bot.id)).map((bot) => bot.id));
    const collaborations = store.groups
      .filter((group) => group.dm === true && group.memberIds.length === 2 && group.memberIds.every((botId) => mapped.has(botId)))
      .map((group) => ({
        groupId: group.id,
        botIds: [group.memberIds[0], group.memberIds[1]] as [string, string],
        lastAt: lastRowAt(group.threadId) ?? group.createdAt,
      }))
      .sort((a, b) => b.lastAt - a.lastAt);
    const handoffs = coordinator.liveEdges().filter((edge) => mapped.has(edge.sourceBotId) && mapped.has(edge.targetBotId) && (!edge.groupId || visible.group(edge.groupId)));
    const links = (state: "queued" | "running") => handoffs.flatMap(({ state: edgeState, ...link }) => (edgeState === state ? [link] : []));
    return (j(res, 200, { collaborations, queued: links("queued"), running: links("running") }), undefined) as void;
  };
}