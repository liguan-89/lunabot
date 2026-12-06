// Read-only connector routes extracted from server/index.ts.
import * as composio from "../composio.ts";
import type { AppConfig } from "../config.ts";

import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

export interface ConnectorReadRouteDeps {
  cfg: AppConfig;
  emailHost: { toolListing: () => Record<string, unknown> | null };
  phones: { toolListing: () => Record<string, unknown> | null };
  desktopManagedOrCloudHome: boolean;
}

export function createConnectorReadRoutes(deps: ConnectorReadRouteDeps): RouteHandler {
  const { cfg, emailHost, phones, desktopManagedOrCloudHome } = deps;
  return async (ctx: RouteContext) => {
    const { method, path, url, json: j, res } = ctx;
    if (method === "GET" && path === "/api/connectors/catalog") {
      const { cards, source, pagination } = await composio.listToolkits(cfg);
      return (j(res, 200, {
        configured: composio.configured(cfg),
        mode: composio.connectionMode(cfg),
        setup: composio.connectorSetup(cfg, desktopManagedOrCloudHome),
        source,
        cards,
        ...(pagination ? { pagination } : {}),
      }), undefined) as void;
    }
    if (method === "GET" && path === "/api/connectors/connected") {
      const availability = composio.connectorAvailability(cfg);
      if (availability !== "configured") {
        return (j(res, 200, {
          configured: false,
          credentialStore: availability === "unreadable" ? "unavailable" : "ok",
          services: {},
        }), undefined) as void;
      }
      const inventory = await composio.connectedServicesInventory(cfg);
      return (j(res, 200, {
        configured: true,
        credentialStore: "ok",
        inventoryComplete: inventory.complete,
        services: inventory.services,
      }), undefined) as void;
    }
    if (method === "GET" && path === "/api/connectors/tools") {
      const availability = composio.connectorAvailability(cfg);
      const nativeTools = { ...emailHost.toolListing(), ...phones.toolListing() };
      if (availability !== "configured") {
        return (j(res, 200, { configured: Object.keys(nativeTools).length > 0, services: nativeTools }), undefined) as void;
      }
      try {
        return (j(res, 200, { configured: true, services: { ...await composio.listConnectorTools(cfg), ...nativeTools } }), undefined) as void;
      } catch (e) {
        return (j(res, 502, { configured: true, services: {}, error: e instanceof Error ? e.message : String(e) }), undefined) as void;
      }
    }
    if (method === "GET" && path === "/api/connectors") {
      const services = (url.searchParams.get("services") ?? "").split(",").filter(Boolean);
      const availability = composio.connectorAvailability(cfg);
      if (availability !== "configured") {
        return (j(res, 200, {
          configured: false,
          credentialStore: availability === "unreadable" ? "unavailable" : "ok",
          services: {},
        }), undefined) as void;
      }
      const status = await composio.connectionStatus(cfg, services.length ? services : composio.CURATED_SLUGS);
      return (j(res, 200, { configured: true, services: status }), undefined) as void;
    }
    return PASS;
  };
}