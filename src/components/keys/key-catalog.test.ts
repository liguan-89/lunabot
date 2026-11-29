import { describe, expect, it } from "vitest";

import type { ConfigStatus } from "@/state/store";
import { keyEntry, shownKeyEntry } from "./key-catalog";

const live = (provider?: "openai" | "azure" | "qwen" | "volc") =>
  ({ live: { configured: false, voice: "", readTypedReplies: true, idleMinutes: 5, ...(provider ? { provider } : {}) } }) as ConfigStatus;

describe("the row for a Live call's key follows the service calls go through", () => {
  it("is OpenAI's own row while OpenAI is the service, endpoint included", () => {
    for (const config of [null, live(), live("openai")]) {
      const row = shownKeyEntry("liveKey", config);
      expect(row.name).toBe("OpenAI");
      expect(row.labelKey).toBe("keys.label.liveKey");
      expect(row.target?.href).toBe("https://platform.openai.com/api-keys");
      expect(row.target?.slot).toBe("openaiLiveKey");
    }
  });

  it("sends a Doubao token to the Volcengine speech console, not to OpenAI's keys page", () => {
    const row = shownKeyEntry("liveKey", live("volc"));
    expect(row.name).toBe("Doubao");
    expect(row.labelKey).toBe("call.live.volcKey");
    expect(row.purposeKey).toBe("keys.purpose.liveKeyVolc");
    expect(row.target?.href).toBe("https://console.volcengine.com/speech/app");
    // An Access Token carries no `sk-` prefix, so nothing may suggest one.
    expect(row.target?.placeholder).toBe("…");
    // It is still saved into the same encrypted slot: the key a call reads does not move.
    expect(row.target?.slot).toBe("openaiLiveKey");
  });

  it("sends a Qwen key to Bailian, whose old DashScope console address is retired", () => {
    const row = shownKeyEntry("liveKey", live("qwen"));
    expect(row.name).toBe("Qwen");
    expect(row.labelKey).toBe("call.live.qwenKey");
    expect(row.purposeKey).toBe("keys.purpose.liveKeyQwen");
    expect(row.target?.href).toBe("https://bailian.console.aliyun.com/?apiKey=1#/api-key");
    expect(row.target?.placeholder).toBe("sk-…");
    expect(row.target?.slot).toBe("openaiLiveKey");
  });

  it("keeps Azure's row, which is about the resource rather than a vendor's key page", () => {
    const row = shownKeyEntry("liveKey", live("azure"));
    expect(row.name).toBe("Azure OpenAI");
    expect(row.purposeKey).toBe("keys.purpose.liveKeyAzure");
    expect(row.target?.href).toBe("https://portal.azure.com");
  });

  it("drops the OpenAI key shape for every own service, so a pasted OpenAI key is flagged rather than taken", () => {
    const openai = keyEntry("liveKey").target?.shape;
    expect(openai?.test("sk-proj-abc")).toBe(true);
    for (const provider of ["azure", "volc", "qwen"] as const) expect(shownKeyEntry("liveKey", live(provider)).target?.shape).toBeUndefined();
    // The plain row keeps it: with OpenAI chosen, an `sk-…` key is exactly what belongs there.
    expect(shownKeyEntry("liveKey", live()).target?.shape).toBe(openai);
  });

  it("leaves every other row alone, whichever service calls use", () => {
    const untouched = ["elevenlabs", "fishAudio", "geminiTts", "composio"] as const;
    for (const id of untouched) expect(shownKeyEntry(id, live("volc"))).toEqual(keyEntry(id));
  });
});