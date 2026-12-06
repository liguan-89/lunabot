// /api/internal/skills (GET) projection extracted from server/index.ts.
import type { AppConfig } from "../config.ts";
import type { BotRecord } from "../store.ts";
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

export interface InternalSkillsRouteDeps {
  cfg: AppConfig;
  skillAuthoringEnabled: (cfg: AppConfig) => boolean;
  internalCapability: () => { threadId: string; skillAuthoring?: boolean; roomHandoffId?: string } | null;
  internalSender: () => BotRecord;
  connectorThread: (botId: string, threadId: string) => unknown;
  store: { groupByThread: (threadId: string) => unknown };
  roomSkillsRefusal: (roomHandoff: boolean) => string;
  skillsHost: unknown;
  listBotSkills: (bot: BotRecord) => unknown;
  listStagedSkillWrites: (botId: string) => unknown[];
  stagedSkillListing: (x: never) => unknown;
}

export function createInternalSkillsRoutes(deps: InternalSkillsRouteDeps): RouteHandler {
  const { cfg, skillAuthoringEnabled, internalCapability, internalSender, connectorThread, store, roomSkillsRefusal, skillsHost, listBotSkills, listStagedSkillWrites, stagedSkillListing } = deps;
  return async (ctx: RouteContext) => {
    const { method, path, json: j, res } = ctx;
    if (method !== "GET" || path !== "/api/internal/skills") return PASS;
    if (!skillAuthoringEnabled(cfg)) return (j(res, 403, { error: "skill authoring is not enabled in Settings" }), undefined) as void;
    const capability = internalCapability();
    if (!capability || !capability.skillAuthoring) return (j(res, 403, { error: capability && store.groupByThread(capability.threadId) ? roomSkillsRefusal(Boolean(capability.roomHandoffId)) : "skill authoring is not enabled for this turn" }), undefined) as void;
    const from = internalSender();
    const fromThreadId = capability.threadId;
    if (!connectorThread(from.id, fromThreadId)) return (j(res, 403, { error: "source conversation does not belong to sender" }), undefined) as void;
    return (j(res, 200, {
      skills: (skillsHost as { harnessListing: (botId: string, skills: unknown) => unknown }).harnessListing(from.id, listBotSkills(from)),
      staged: listStagedSkillWrites(from.id).map((entry) => stagedSkillListing(entry as never)),
    }), undefined) as void;
  };
}