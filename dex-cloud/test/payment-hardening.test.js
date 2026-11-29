import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { test } from "node:test";

import { loadConfig } from "../src/config.js";
import { b64u, relaySigningKey } from "../src/crypto.js";
import { createApp } from "../src/server.js";
import { openStore } from "../src/store.js";

function baseConfig() {
  return loadConfig({
    LUNABOT_CLOUD_DB: ":memory:",
    LUNABOT_CLOUD_ORIGIN: "https://cloud.dexai.vip",
    LUNABOT_CLOUD_RELAY_TOKEN_SEED: b64u(randomBytes(32)),
    LUNABOT_CLOUD_DEV_CODES: "1",
    LUNABOT_CLOUD_PLAN_MODE: "pro",
  });
}

function paymentConfig() {
  const cfg = baseConfig();
  cfg.dodo.apiKey = "dodo_test_key";
  cfg.dodo.webhookKey = `whsec_${Buffer.from("test-webhook-secret").toString("base64")}`;
  cfg.dodo.productIds = { starter: "pdt_starter", personal: "pdt_personal", pro: "pdt_pro", max: "pdt_max" };
  return cfg;
}

async function start(config, payments) {
  const store = openStore(":memory:");
  const codes = [];
  const emailer = async ({ text }) => codes.push(text.match(/\b\d{8}\b/)?.[0] ?? "");
  const server = createServer(createApp({ config, store, emailer, relayKey: relaySigningKey(config.relaySeed), payments, log: () => {} }));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, store, codes, base: `http://127.0.0.1:${server.address().port}` };
}

async function call(app, method, path, body, token) {
  const response = await fetch(`${app.base}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

async function desktopSignIn(app, email) {
  const started = await call(app, "POST", "/api/cloud/app/sign-in/start", { email, deviceName: "Test", platform: "darwin", appVersion: "2.1.17" });
  const verified = await call(app, "POST", "/api/cloud/app/sign-in/verify", { attempt: started.body.attempt, code: app.codes.at(-1) });
  return verified.body.accessToken;
}

function signedWebhook(body, secret) {
  const raw = JSON.stringify(body);
  const id = `wh_${randomBytes(8).toString("hex")}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(`${id}.${timestamp}.${raw}`).digest("base64");
  return { raw, headers: { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": String(timestamp), "webhook-signature": `v1,${signature}` } };
}

async function postWebhook(app, body, secret) {
  const signed = signedWebhook(body, secret);
  const response = await fetch(`${app.base}/api/cloud/webhooks/dodo`, { method: "POST", headers: signed.headers, body: signed.raw });
  return { status: response.status, body: await response.json() };
}

function subscriptionEvent(account, status, timestamp, extra = {}) {
  return {
    business_id: "bus_test",
    type: `subscription.${status}`,
    timestamp,
    data: {
      payload_type: "Subscription",
      subscription_id: "sub_123",
      customer: { customer_id: "cus_123", email: account.email },
      product_id: "pdt_pro",
      status,
      cancel_at_next_billing_date: false,
      next_billing_date: "2026-12-29T00:00:00Z",
      metadata: { lunabot_account_id: account.id },
      ...extra,
    },
  };
}

async function close(app) {
  app.server.close();
  app.store.close();
}

test("a partial Dodo configuration does not grant the self-hosted licence, and public trials follow configuration", async () => {
  const cfg = baseConfig();
  cfg.dodo.apiKey = "partial-key";
  cfg.dodo.trialDays = 14;
  const app = await start(cfg);
  try {
    const token = await desktopSignIn(app, "partial@example.com");
    const session = await call(app, "GET", "/api/cloud/desktop/session", undefined, token);
    assert.equal(session.body.entitlement.plan, "free");
    const offer = await call(app, "GET", "/api/public/config");
    assert.equal(offer.body.trialDays, 14);
    assert.equal(offer.body.trial.days, 14);
    assert.ok(offer.body.plans.every((plan) => plan.trialDays === 14));
  } finally {
    await close(app);
  }
});

test("an upgrade is refused when the recurring price rises even if today’s charge does not", async () => {
  let previews = 0, changes = 0;
  const payments = {
    async previewPlanChange() {
      previews += 1;
      return {
        immediate_charge: { summary: { total_amount: 1000, tax: 0, currency: "USD" } },
        new_plan: { recurring_pre_tax_amount: previews === 1 ? 8900 : 9000, status: "active", next_billing_date: "2026-12-29T00:00:00Z" },
      };
    },
    async changePlan() { changes += 1; return {}; },
  };
  const app = await start(paymentConfig(), payments);
  try {
    const token = await desktopSignIn(app, "recurring@example.com");
    const account = app.store.accountByEmail("recurring@example.com");
    app.store.updatePlan(account.id, { tier: "pro", status: "active", expiresAt: Date.now() + 20 * 86_400_000 });
    app.store.upsertPaymentSubscription({ accountId: account.id, customerId: "cus_123", subscriptionId: "sub_123", productId: "pdt_pro", status: "active" });
    const preview = await call(app, "POST", "/api/cloud/desktop/upgrade/preview", { plan: "max", source: "app_settings" }, token);
    const answer = await call(app, "POST", "/api/cloud/desktop/upgrade", { plan: "max", source: "app_settings", confirmation: preview.body.confirmation }, token);
    assert.equal(answer.status, 409);
    assert.equal(answer.body.error, "price_changed");
    assert.equal(changes, 0);
    assert.equal(app.store.accountById(account.id).plan_tier, "pro");
  } finally {
    await close(app);
  }
});

test("paused subscriptions revoke access and an older webhook cannot reactivate them", async () => {
  const cfg = paymentConfig();
  const app = await start(cfg, {});
  try {
    await desktopSignIn(app, "paused@example.com");
    const account = app.store.accountByEmail("paused@example.com");
    const first = subscriptionEvent(account, "active", "2026-11-01T00:00:00Z");
    assert.equal((await postWebhook(app, first, cfg.dodo.webhookKey)).status, 200);
    assert.equal(app.store.accountById(account.id).plan_status, "active");

    const paused = subscriptionEvent(account, "paused", "2026-11-02T00:00:00Z");
    assert.equal((await postWebhook(app, paused, cfg.dodo.webhookKey)).status, 200);
    assert.equal(app.store.accountById(account.id).plan_status, "paused");

    const stale = subscriptionEvent(account, "active", "2026-11-01T12:00:00Z");
    const answer = await postWebhook(app, stale, cfg.dodo.webhookKey);
    assert.equal(answer.body.stale, true);
    assert.equal(app.store.accountById(account.id).plan_status, "paused");
  } finally {
    await close(app);
  }
});

test("an inactive plan cannot wake or pair its cloud", async () => {
  const app = await start(baseConfig());
  try {
    const token = await desktopSignIn(app, "inactive@example.com");
    const account = app.store.accountByEmail("inactive@example.com");
    app.store.updatePlan(account.id, { tier: "pro", status: "expired", expiresAt: Date.now() - 1 });
    app.store.insertCloud({ id: "cloud_main", accountId: account.id, name: "Main", status: "ready", role: "owner", tier: "pro" });
    for (const path of ["/api/cloud/desktop/wake", "/api/cloud/desktop/pairing"]) {
      const answer = await call(app, "POST", path, {}, token);
      assert.equal(answer.status, 403);
      assert.equal(answer.body.error, "payment_required");
    }
  } finally {
    await close(app);
  }
});


test("a renewal webhook advances the paid period instead of expiring the account", async () => {
  const cfg = paymentConfig();
  const app = await start(cfg, {});
  try {
    await desktopSignIn(app, "renewal@example.com");
    const account = app.store.accountByEmail("renewal@example.com");
    assert.equal((await postWebhook(app, subscriptionEvent(account, "active", "2026-11-01T00:00:00Z"), cfg.dodo.webhookKey)).status, 200);
    const renewed = subscriptionEvent(account, "active", "2026-12-29T00:00:01Z", {
      payment_id: "pay_renewal_1",
      next_billing_date: "2027-01-29T00:00:00Z",
    });
    renewed.type = "subscription.renewed";
    assert.equal((await postWebhook(app, renewed, cfg.dodo.webhookKey)).status, 200);
    const row = app.store.accountById(account.id);
    assert.equal(row.plan_status, "active");
    assert.equal(Number(row.plan_expires_at), Date.parse("2027-01-29T00:00:00Z"));
  } finally {
    await close(app);
  }
});

test("a second subscription cannot overwrite an active subscription", async () => {
  const cfg = paymentConfig();
  const app = await start(cfg, {});
  try {
    await desktopSignIn(app, "duplicate@example.com");
    const account = app.store.accountByEmail("duplicate@example.com");
    assert.equal((await postWebhook(app, subscriptionEvent(account, "active", "2026-11-01T00:00:00Z"), cfg.dodo.webhookKey)).status, 200);
    const second = subscriptionEvent(account, "active", "2026-11-01T00:01:00Z", {
      subscription_id: "sub_second",
      product_id: "pdt_max",
    });
    const answer = await postWebhook(app, second, cfg.dodo.webhookKey);
    assert.equal(answer.body.reason, "duplicate_subscription");
    const row = app.store.paymentSubscription(account.id);
    assert.equal(row.subscription_id, "sub_123");
    assert.equal(row.product_id, "pdt_pro");
    assert.equal(app.store.accountById(account.id).plan_tier, "pro");
  } finally {
    await close(app);
  }
});
