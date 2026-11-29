import type { AppConfig } from "./config.ts";

/** Claude Code and pi's anthropic-messages both request `<baseUrl>/v1/messages`; a saved endpoint ending in
 * `/v1` (as OpenAI-compatible URLs are usually written) would double into /v1/v1/messages there. */
export function anthropicMessagesBaseUrl(url: string): string {
  return url.replace(/\/+$/, "").replace(/\/v1$/i, "");
}

/** The workspace Anthropic key for one Claude instance: Claude (API key) always runs on it, and "every Claude bot"
 * (unset means on) adds every other Claude instance without taking it from Claude (API key). */
export function anthropicKeyEnv(anthropic: AppConfig["anthropic"], claudeApiInstance: boolean): Record<string, string> {
  if (!anthropic?.key || (!claudeApiInstance && anthropic.everyClaudeBot === false)) return {};
  return { ANTHROPIC_API_KEY: anthropic.key, ...(anthropic.url ? { ANTHROPIC_BASE_URL: anthropicMessagesBaseUrl(anthropic.url) } : {}) };
}
