import assert from "node:assert/strict";
import { test } from "node:test";

import { createPaymentClient, verifyDodoWebhook } from "../src/payments.js";
import { createHmac } from "node:crypto";

test("Dodo plan changes use the prorated difference while keeping the billing cycle", async () => {
  const bodies = [];
  const client = createPaymentClient({
    dodo: { apiKey: "key", baseUrl: "https://test.dodopayments.com" },
  }, async (url, init) => {
    bodies.push({ url, body: JSON.parse(init.body), idempotencyKey: init.headers["idempotency-key"] ?? null });
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  });
  await client.previewPlanChange("sub_123", "pdt_max");
  await client.changePlan("sub_123", "pdt_max", "confirm_123");
  assert.equal(bodies.length, 2);
  for (const call of bodies) assert.equal(call.body.proration_billing_mode, "prorated_immediately_keep_cycle");
  assert.equal(bodies[0].idempotencyKey, null);
  assert.equal(bodies[1].idempotencyKey, "confirm_123");
});

test("Dodo webhook signatures verify the exact raw body and reject a changed body", () => {
  const secret = `whsec_${Buffer.from("webhook-secret").toString("base64")}`;
  const raw = JSON.stringify({ type: "subscription.active", data: { payload_type: "Subscription" } });
  const id = "wh_test";
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", Buffer.from("webhook-secret", "utf8")).update(`${id}.${timestamp}.${raw}`).digest("base64");
  const headers = { "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": `v1,${signature}` };
  assert.equal(verifyDodoWebhook(Buffer.from(raw), headers, secret), true);
  assert.equal(verifyDodoWebhook(Buffer.from(`${raw} `), headers, secret), false);
});
