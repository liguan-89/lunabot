// /api/internal/shared-computers (GET + POST) projection extracted from server/index.ts.
import { lentScreenResult } from "../lent-screen-guidance.ts";
import { sharedComputerOperation, type SharedComputers } from "../shared-computers.ts";
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

export interface InternalSharedComputersRouteDeps {
  store: { bot: (id: string) => { computer?: string } | null | undefined };
  botLending: () => boolean;
  internalCapability: () => unknown;
  internalCapabilityIsActive: unknown;
  sharedComputerPrincipal: unknown;
  sharedComputers: SharedComputers;
  readInternalBody: () => Promise<unknown>;
  cloudHome: boolean;
  cloudTeam: boolean;
  cloudHomeLender: string;
  cloudLendingRefusalNotice: unknown;
  cloudLendingRefusalForBot: unknown;
  managedPolicy: { computerRefusal: (what: "thisComputer") => string | null | undefined };
}

type Capability = { botId: string; threadId: string; generation: string };
type ActiveCheck = (capability: Capability) => boolean;
type PrincipalOf = (capability: Capability) => string | null;
type RefusalOf = (capability: Capability) => string | null;

export function createInternalSharedComputersRoutes(deps: InternalSharedComputersRouteDeps): RouteHandler {
  const {
    store, botLending, internalCapability, internalCapabilityIsActive,
    sharedComputerPrincipal, sharedComputers, readInternalBody,
    cloudHome, cloudTeam, cloudHomeLender,
    cloudLendingRefusalNotice, cloudLendingRefusalForBot, managedPolicy,
  } = deps;
  const isActive = internalCapabilityIsActive as ActiveCheck;
  const principalOf = sharedComputerPrincipal as PrincipalOf;
  const refusalNotice = cloudLendingRefusalNotice as RefusalOf;
  const refusalForBot = cloudLendingRefusalForBot as RefusalOf;
  return async (ctx: RouteContext) => {
    const { method, path, json: j, res } = ctx;
    if (method === "GET" && path === "/api/internal/shared-computers" && botLending()) {
      const capability = internalCapability() as Capability | null;
      if (!capability) return PASS;
      const principal = principalOf(capability);
      await sharedComputers.settledAfterWake(principal, () => isActive(capability));
      // `say` too: the bot says why instead of asking the person to open Luna Bot, which can't help while the computer is lent already.
      const why = cloudHome && !principal && (cloudTeam || sharedComputers.status(cloudHomeLender).length > 0)
        ? refusalNotice(capability)
        : null;
      return (j(res, 200, {
        computers: sharedComputers.list(principal),
        ...sharedComputers.away(principal),
        ...sharedComputers.screenNotLent(principal),
        ...(why ? { unavailable: refusalForBot(capability), say: why } : {}),
      }), undefined) as void;
    }
    if (method === "POST" && path === "/api/internal/shared-computers" && botLending()) {
      const capability = internalCapability() as Capability | null;
      if (!capability) return PASS;
      const parsed = sharedComputerOperation.safeParse(await readInternalBody());
      if (!botLending()) return (j(res, 404, { error: "unknown internal endpoint" }), undefined) as void;
      if (!parsed.success) return (j(res, 400, { error: "Invalid shared computer operation" }), undefined) as void;
      // The bot's own "no computer" setting holds on a lent screen too.
      if (["computer_tools", "computer_call"].includes(parsed.data.action) && store.bot(capability.botId)?.computer === "off") {
        return (j(res, 403, { error: "This bot has no computer. Change its Computer setting to use a shared computer's apps and screen." }), undefined) as void;
      }
      const principal = principalOf(capability);
      const why = (cloudTeam ? managedPolicy.computerRefusal("thisComputer") : null)
        ?? (cloudHome && !principal ? refusalForBot(capability) : null);
      if (why) return (j(res, 403, { error: why }), undefined) as void;
      return (j(res, 200, {
        result: lentScreenResult(
          parsed.data,
          await sharedComputers.request(parsed.data, principal, () => botLending() && isActive(capability)),
        ),
      }), undefined) as void;
    }
    return PASS;
  };
}
