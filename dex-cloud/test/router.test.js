import assert from "node:assert/strict";
import { connect } from "node:net";
import { test } from "node:test";

import { loadConfig } from "../src/config.js";
import { createRouter } from "../src/router.js";
import { openStore } from "../src/store.js";

test("the cloud router refuses an expired plan before dialing its container", async () => {
  const store = openStore(":memory:");
  const config = loadConfig({ LUNABOT_CLOUD_DB: ":memory:", LUNABOT_CLOUD_ORIGIN: "https://cloud.dexai.vip" });
  store.insertAccount({ id: "acc-1", email: "expired@example.com", planTier: "pro", planStatus: "expired", planExpiresAt: Date.now() - 1 });
  store.insertCloud({ id: "c-expired0001", accountId: "acc-1", name: "Expired", status: "ready", role: "owner", hostname: "c-expired0001.cloud.dexai.vip" });
  const router = createRouter({ config, store, log: () => {} });
  await new Promise((resolve) => router.listen(0, "127.0.0.1", resolve));
  try {
    const answer = await new Promise((resolve, reject) => {
      const socket = connect(router.address().port, "127.0.0.1");
      const chunks = [];
      socket.on("connect", () => socket.end("GET / HTTP/1.1\r\nHost: c-expired0001.cloud.dexai.vip\r\nConnection: close\r\n\r\n"));
      socket.on("data", (chunk) => chunks.push(chunk));
      socket.on("close", () => resolve(Buffer.concat(chunks).toString("latin1")));
      socket.on("error", reject);
    });
    assert.match(answer, /^HTTP\/1\.1 402 Payment Required\r\n/);
  } finally {
    router.close();
    store.close();
  }
});
