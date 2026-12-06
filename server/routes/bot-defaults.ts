// Bot defaults + skill preview for new bots. Extracted from server/index.ts.
import { z } from "zod";

import * as table from "./table.ts";
import type { RouteContext, RouteHandler } from "./table.ts";

export interface BotDefaultsRouteDeps {
  cfg: { newBotDefaults?: unknown };
  store: { bots: Array<{ name: string }> };
  defaultSelection: () => Promise<unknown>;
  pickBotName: (names: string[]) => string;
  fetchSkillFromSource: (source: string) => Promise<{ skills: Array<{ files: Array<{ path: string; content: Buffer }>; source: string }> } | { error: string }>;
  parseSkillMd: (text: string) => { name: string; description: string } | { error: string };
  scanSkillText: (text: string) => string[];
  botSkillTemplateSchema: { safeParse: (v: unknown) => { success: boolean; data?: unknown; error?: { message: string } } };
  newBotDefaultsSchema: { parse: (v: unknown) => unknown };
  structuredClone: <T>(v: T) => T;
}

export function createBotDefaultsRoutes(deps: BotDefaultsRouteDeps): RouteHandler {
  const { cfg, store, defaultSelection, pickBotName, fetchSkillFromSource, parseSkillMd, scanSkillText, botSkillTemplateSchema, newBotDefaultsSchema } = deps;
  return async (ctx: RouteContext) => {
    const { method, path, req, res } = ctx;
    const j = ctx.json;
    const rb = ctx.readBody;
    if (method === "GET" && path === "/api/bot-defaults") {
      return (j(res, 200, {
        defaults: structuredClone(cfg.newBotDefaults ?? newBotDefaultsSchema.parse({})),
        modelSelection: await defaultSelection(),
        suggestedName: pickBotName(store.bots.map((bot) => bot.name)),
      }), undefined) as void;
    }
    if (method === "POST" && path === "/api/bot-defaults/skills/preview") {
      const checked = z.object({ source: z.string().min(1).max(2000) }).strict().safeParse(await rb(req));
      if (!checked.success) return (j(res, 400, { error: checked.error.message }), undefined) as void;
      const input = checked.data;
      const fetched = await fetchSkillFromSource(input.source);
      if ("error" in fetched) return (j(res, 422, { error: fetched.error }), undefined) as void;
      const skills: unknown[] = [];
      for (const skill of fetched.skills) {
        const text = skill.files.find((file) => file.path === "SKILL.md")?.content.toString("utf8");
        if (text === undefined) continue;
        const parsed = parseSkillMd(text);
        if ("error" in parsed) return (j(res, 422, { error: parsed.error }), undefined) as void;
        const extra = skill.files.length - 1;
        const skippedWarnings = extra > 0 ? [`${extra} supporting file${extra === 1 ? "" : "s"} left out — a skill added while making a bot keeps only SKILL.md; import it from the bot's Skills afterwards for the whole folder`] : [];
        const template = botSkillTemplateSchema.safeParse({ name: parsed.name, description: parsed.description, source: skill.source, text,
          enabled: false, warnings: [...scanSkillText(text), ...skippedWarnings] });
        if (!template.success) return (j(res, 422, { error: template.error?.message ?? "invalid" }), undefined) as void;
        skills.push(template.data);
      }
      return (j(res, 200, { skills }), undefined) as void;
    }
    return table.PASS;
  };
}