import { describe, expect, it } from "vitest";

import { anthropicKeyEnv, anthropicMessagesBaseUrl } from "./anthropic-key-env.ts";

describe("anthropicKeyEnv", () => {
  it("passes the key to every Claude instance unless the opt-out is set", () => {
    expect(anthropicKeyEnv({ key: "sk-1" }, false)).toEqual({ ANTHROPIC_API_KEY: "sk-1" });
    expect(anthropicKeyEnv({ key: "sk-1" }, true)).toEqual({ ANTHROPIC_API_KEY: "sk-1" });
    expect(anthropicKeyEnv({ key: "sk-1", everyClaudeBot: false }, false)).toEqual({});
    expect(anthropicKeyEnv({ key: "sk-1", everyClaudeBot: false }, true)).toEqual({ ANTHROPIC_API_KEY: "sk-1" });
    expect(anthropicKeyEnv(undefined, true)).toEqual({});
    expect(anthropicKeyEnv({}, true)).toEqual({});
  });

  it("forwards a custom endpoint as ANTHROPIC_BASE_URL minus the /v1 tail Claude Code re-adds", () => {
    const env = anthropicKeyEnv({ key: "sk-1", url: "https://api.tk1688.com/v1" }, true);
    expect(env).toEqual({ ANTHROPIC_API_KEY: "sk-1", ANTHROPIC_BASE_URL: "https://api.tk1688.com" });
  });
});

describe("anthropicMessagesBaseUrl", () => {
  it.each([
    ["https://api.tk1688.com/v1", "https://api.tk1688.com"],
    ["https://api.tk1688.com/v1/", "https://api.tk1688.com"],
    ["https://api.tk1688.com/V1", "https://api.tk1688.com"],
    ["https://api.deepseek.com/anthropic/v1", "https://api.deepseek.com/anthropic"],
    ["https://api.deepseek.com/anthropic", "https://api.deepseek.com/anthropic"],
    ["https://api.anthropic.com/", "https://api.anthropic.com"],
    ["http://127.0.0.1:8317/v2", "http://127.0.0.1:8317/v2"],
  ])("%s → %s", (input, expected) => {
    expect(anthropicMessagesBaseUrl(input)).toBe(expected);
  });
});
