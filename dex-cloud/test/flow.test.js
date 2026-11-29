import assert from "node:assert/strict";
import { createHmac, createPublicKey, randomBytes, verify } from "node:crypto";
import { createServer } from "node:http";
import { test } from "node:test";

import { loadConfig } from "../src/config.js";
import { b64u, relaySigningKey } from "../src/crypto.js";
import { createApp } from "../src/server.js";
import { openStore } from "../src/store.js";

function start(config, { payments = undefined } = {}) {
  const store = openStore(":memory:");
  const codes = [];
  const emailer = async ({ to, text }) => {
    const match = text.match(/\b\d{8}\b/);
    codes.push({ to, code: match ? match[0] : "" });
  };
  const relayKey = relaySigningKey(config.relaySeed);
  const server = createServer(createApp({ config, store, emailer, relayKey, payments, log: (message) => process.stderr.write(`[test] ${message}\n`) }));
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, store, codes, base: `http://127.0.0.1:${server.address().port}`, config }));
  });
}

async function call(base, method, path, body, token, headers = {}) {
  const init = {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  };
  if (body !== undefined && method !== "GET" && method !== "HEAD") init.body = JSON.stringify(body);
  const response = await fetch(`${base}${path}`, init);
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: response.status, body: json, headers: response.headers };
}

const config = () => loadConfig({
  LUNABOT_CLOUD_DB: ":memory:",
  LUNABOT_CLOUD_ORIGIN: "https://cloud.dexai.vip",
  LUNABOT_CLOUD_RELAY_TOKEN_SEED: b64u(randomBytes(32)),
  LUNABOT_CLOUD_DEV_CODES: "1",
  LUNABOT_CLOUD_SIGNUP_OPEN: "1",
  LUNABOT_CLOUD_PLAN_MODE: "pro",
});

async function desktopSignIn(app, email) {
  const started = await call(app.base, "POST", "/api/cloud/app/sign-in/start", {
    email,
    deviceName: "Test computer",
    platform: "darwin",
    appVersion: "2.1.17",
  });
  assert.equal(started.status, 200);
  const verified = await call(app.base, "POST", "/api/cloud/app/sign-in/verify", {
    attempt: started.body.attempt,
    code: app.codes.at(-1).code,
  });
  assert.equal(verified.status, 200);
  return verified.body.accessToken;
}

test("device approval issues a session and the session carries a licence", async () => {
  const app = await start(config());
  try {
    const authorize = await call(app.base, "POST", "/api/cloud/desktop/authorize", {
      deviceName: "Mac mini",
      platform: "darwin",
      appVersion: "2.0.0",
    });
    assert.equal(authorize.status, 200);
    assert.equal(authorize.body.cloudContractVersion, 1);
    assert.match(authorize.body.deviceCode, /^[A-Za-z0-9_-]{43}$/);
    assert.match(authorize.body.userCode, /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
    assert.equal(authorize.body.verificationUriComplete, `https://cloud.dexai.vip/cloud/desktop?code=${authorize.body.userCode}`);

    const pending = await call(app.base, "POST", "/api/cloud/desktop/token", { deviceCode: authorize.body.deviceCode });
    assert.equal(pending.status, 400);
    assert.equal(pending.body.error, "authorization_pending");

    const approval = await call(app.base, "POST", "/api/cloud/desktop/approve/start", {
      userCode: authorize.body.userCode,
      email: "Owner@Example.com",
    });
    assert.equal(approval.status, 200);
    const approvalCode = app.codes.at(-1).code;
    assert.match(approvalCode, /^\d{8}$/);

    const approved = await call(app.base, "POST", "/api/cloud/desktop/approve/verify", {
      userCode: authorize.body.userCode,
      attempt: approval.body.attempt,
      code: approvalCode,
    });
    assert.equal(approved.status, 200);

    const token = await call(app.base, "POST", "/api/cloud/desktop/token", { deviceCode: authorize.body.deviceCode });
    assert.equal(token.status, 200);
    assert.match(token.body.accessToken, /^omc_[A-Za-z0-9_-]{43}$/);
    assert.equal(token.body.account.email, "owner@example.com");

    const session = await call(app.base, "GET", "/api/cloud/desktop/session", undefined, token.body.accessToken);
    assert.equal(session.status, 200);
    assert.equal(session.body.entitlement.plan, "pro");
    assert.equal(session.body.entitlement.status, "active");
    assert.deepEqual(session.body.clouds, []);
    assert.equal(session.body.account.email, "owner@example.com");
  } finally {
    app.server.close();
    app.store.close();
  }
});

test("email sign-in issues a grant and rejects a wrong code", async () => {
  const app = await start(config());
  try {
    const startResponse = await call(app.base, "POST", "/api/cloud/app/sign-in/start", {
      email: "person@example.com",
      deviceName: "Windows PC",
      platform: "win32",
      appVersion: "2.0.0",
    });
    assert.equal(startResponse.status, 200);
    const code = app.codes.at(-1).code;

    const wrong = await call(app.base, "POST", "/api/cloud/app/sign-in/verify", {
      attempt: startResponse.body.attempt,
      code: "00000000",
    });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.error, "invalid_code");

    const ok = await call(app.base, "POST", "/api/cloud/app/sign-in/verify", {
      attempt: startResponse.body.attempt,
      code,
    });
    assert.equal(ok.status, 200);
    assert.match(ok.body.accessToken, /^omc_/);
    assert.equal(ok.body.account.email, "person@example.com");
  } finally {
    app.server.close();
    app.store.close();
  }
});

test("upgrade preview and upgrade are unavailable while no payment provider can confirm them, and never change the plan", async () => {
  const app = await start(config());
  try {
    const token = await desktopSignIn(app, "upgrade@example.com");
    const account = app.store.accountByEmail("upgrade@example.com");
    app.store.updatePlan(account.id, { tier: "pro", status: "active", expiresAt: Date.now() + 20 * 24 * 60 * 60_000 });
    const before = app.store.accountByEmail("upgrade@example.com");

    for (const path of ["/api/cloud/desktop/upgrade/preview", "/api/cloud/desktop/upgrade"]) {
      const response = await call(app.base, "POST", path, { plan: "max", source: "app_usage", confirmation: "x".repeat(43) }, token);
      assert.equal(response.status, 503);
      assert.equal(response.body.error, "temporarily_unavailable");
    }
    const after = app.store.accountByEmail("upgrade@example.com");
    assert.equal(after.plan_tier, before.plan_tier);
    assert.equal(after.plan_expires_at, before.plan_expires_at);
    assert.equal(after.plan_version, before.plan_version);

    const invalid = await call(app.base, "POST", "/api/cloud/desktop/upgrade/preview", { plan: "gold", source: "app_usage" }, token);
    assert.equal(invalid.status, 400);
  } finally {
    app.server.close();
    app.store.close();
  }
});

test("cancel feedback, room answers and Cloud interest are kept instead of acknowledged and dropped", async () => {
  const app = await start(config());
  try {
    const token = await desktopSignIn(app, "feedback@example.com");
    const account = app.store.accountByEmail("feedback@example.com");
    app.store.insertCloud({ id: "cloud-one", accountId: account.id, name: "My Cloud", status: "ready", role: "owner" });

    const feedback = await call(app.base, "POST", "/api/cloud/desktop/feedback", {
      cloudId: "cloud-one",
      answer: "price",
      expected: "  A cheaper plan.  ",
      improve: "  Make setup clearer.  ",
    }, token);
    assert.equal(feedback.status, 200);
    const savedFeedback = app.store.db.prepare("SELECT * FROM cloud_feedback WHERE account_id = ?").all(account.id);
    assert.equal(savedFeedback.length, 1);
    assert.equal(savedFeedback[0].cloud_id, "cloud-one");
    assert.equal(savedFeedback[0].answer, "price");
    assert.equal(savedFeedback[0].expected, "A cheaper plan.");
    assert.equal(savedFeedback[0].improve, "Make setup clearer.");

    const foreign = await call(app.base, "POST", "/api/cloud/desktop/feedback", { cloudId: "cloud-missing", answer: "price" }, token);
    assert.equal(foreign.status, 404);
    assert.equal(app.store.db.prepare("SELECT COUNT(*) AS n FROM cloud_feedback").get().n, 1);

    for (let index = 0; index < 2; index += 1) {
      const interest = await call(app.base, "POST", "/api/cloud/desktop/interest", { kind: "another_cloud" }, token);
      assert.equal(interest.status, 200);
      assert.deepEqual(interest.body, { ok: true });
    }
    assert.equal(app.store.db.prepare("SELECT COUNT(*) AS n FROM cloud_interests WHERE account_id = ? AND kind = 'another_cloud'").get(account.id).n, 1);

    const room = await call(app.base, "POST", "/api/cloud/desktop/room", { id: "memory-offer", answer: "not_now" }, token);
    assert.equal(room.status, 200);
    assert.equal(app.store.db.prepare("SELECT answer FROM room_answers WHERE account_id = ? AND offer_id = 'memory-offer'").get(account.id).answer, "not_now");

    const resize = await call(app.base, "POST", "/api/cloud/desktop/resize-now", {}, token);
    assert.equal(resize.status, 503);
    assert.equal(resize.body.error, "temporarily_unavailable");
  } finally {
    app.server.close();
    app.store.close();
  }
});

test("email-only product-update consent returns a stable receipt and withdrawal updates the same address", async () => {
  const app = await start(config());
  try {
    const optIn = await call(app.base, "POST", "/api/updates-consent", {
      status: "opted_in",
      email: " Person@Example.com ",
      installId: "install-abc123",
      textVersion: "2026-10-23",
    });
    assert.equal(optIn.status, 200);
    assert.match(optIn.body.receipt, /^[A-Za-z0-9_-]{43}$/);

    const again = await call(app.base, "POST", "/api/updates-consent", {
      status: "opted_in",
      email: "person@example.com",
      installId: "install-abc123",
      textVersion: "2026-10-23",
    });
    assert.equal(again.status, 200);
    assert.equal(again.body.receipt, optIn.body.receipt);
    assert.equal(app.store.db.prepare("SELECT COUNT(*) AS n FROM email_consents").get().n, 1);

    const withdrawn = await call(app.base, "POST", "/api/updates-consent", { status: "withdrawn", receipt: optIn.body.receipt });
    assert.equal(withdrawn.status, 200);
    assert.deepEqual(withdrawn.body, { ok: true });
    assert.equal(app.store.db.prepare("SELECT status FROM email_consents WHERE email = 'person@example.com'").get().status, "withdrawn");

    const unknown = await call(app.base, "POST", "/api/updates-consent", { status: "withdrawn", receipt: `omc_${"x".repeat(39)}` });
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.error, "unknown_receipt");
    const invalid = await call(app.base, "POST", "/api/updates-consent", { status: "opted_in", email: "not-an-email", installId: "install-abc123", textVersion: "2026-10-23" });
    assert.equal(invalid.status, 400);
  } finally {
    app.server.close();
    app.store.close();
  }
});

const paymentConfig = () => {
  const base = config();
  return {
    ...base,
    dodo: {
      ...base.dodo,
      apiKey: "dodo_test_key",
      webhookKey: `whsec_${Buffer.from("test-webhook-secret").toString("base64")}`,
      productIds: { starter: "pdt_starter", personal: "pdt_personal", pro: "pdt_pro", max: "pdt_max" },
    },
  };
};

test("upgrade preview quotes through Dodo and only its one-time confirmation can change the plan", async () => {
  const calls = [];
  const payments = {
    async previewPlanChange(subscriptionId, productId) {
      calls.push(["preview", subscriptionId, productId]);
      return {
        immediate_charge: { summary: { total_amount: 1234, tax: 100, currency: "USD" } },
        new_plan: { recurring_pre_tax_amount: 8900, status: "active", next_billing_date: "2026-12-29T00:00:00Z" },
      };
    },
    async changePlan(subscriptionId, productId) {
      calls.push(["change", subscriptionId, productId]);
      return {};
    },
    async getSubscription() {
      return {
        subscription_id: "sub_123",
        customer: { customer_id: "cus_123" },
        product_id: "pdt_max",
        status: "active",
        cancel_at_next_billing_date: false,
        next_billing_date: "2026-12-29T00:00:00Z",
      };
    },
  };
  const app = await start(paymentConfig(), { payments });
  try {
    const token = await desktopSignIn(app, "upgrade@example.com");
    const account = app.store.accountByEmail("upgrade@example.com");
    app.store.updatePlan(account.id, { tier: "pro", status: "active", expiresAt: Date.now() + 20 * 86_400_000 });
    app.store.upsertPaymentSubscription({
      accountId: account.id,
      customerId: "cus_123",
      subscriptionId: "sub_123",
      productId: "pdt_pro",
      status: "active",
      nextBillingAt: Date.now() + 20 * 86_400_000,
    });

    const refused = await call(app.base, "POST", "/api/cloud/desktop/upgrade", { plan: "max", source: "app_settings", confirmation: "x".repeat(43) }, token);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, "confirmation_required");

    const preview = await call(app.base, "POST", "/api/cloud/desktop/upgrade/preview", { plan: "max", source: "app_settings" }, token);
    assert.equal(preview.status, 200);
    assert.equal(preview.body.tier, "max");
    assert.equal(preview.body.from, "pro");
    assert.equal(preview.body.price, 8900);
    assert.equal(preview.body.chargeNow, 1234);
    assert.equal(preview.body.tax, 100);
    assert.match(preview.body.confirmation, /^[A-Za-z0-9_-]{43}$/);
    assert.deepEqual(calls, [["preview", "sub_123", "pdt_max"]]);
    assert.equal(app.store.accountById(account.id).plan_tier, "pro");

    const upgraded = await call(app.base, "POST", "/api/cloud/desktop/upgrade", {
      plan: "max",
      source: "app_settings",
      confirmation: preview.body.confirmation,
    }, token);
    assert.equal(upgraded.status, 200);
    assert.deepEqual(upgraded.body, { cloudContractVersion: 1, status: "upgraded", tier: "max" });
    assert.deepEqual(calls.at(-1), ["change", "sub_123", "pdt_max"]);
    assert.equal(app.store.accountById(account.id).plan_tier, "max");
    assert.equal(app.store.paymentSubscription(account.id).product_id, "pdt_max");

    const replay = await call(app.base, "POST", "/api/cloud/desktop/upgrade", {
      plan: "max",
      source: "app_settings",
      confirmation: preview.body.confirmation,
    }, token);
    assert.equal(replay.status, 409);
    assert.equal(calls.filter(([name]) => name === "change").length, 1);
  } finally {
    app.server.close();
    app.store.close();
  }
});

function signedDodoWebhook(body, secret) {
  const raw = JSON.stringify(body);
  const id = `wh_${randomBytes(8).toString("hex")}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(`${id}.${timestamp}.${raw}`).digest("base64");
  return { raw, headers: { "webhook-id": id, "webhook-timestamp": String(timestamp), "webhook-signature": `v1,${signature}` } };
}

test("an upgrade is refused without charge when Dodo's confirmed price has increased", async () => {
  let previewCalls = 0, changeCalls = 0;
  const payments = {
    async previewPlanChange() {
      previewCalls += 1;
      return {
        immediate_charge: { summary: { total_amount: previewCalls === 1 ? 1000 : 1500, tax: 0, currency: "USD" } },
        new_plan: { recurring_pre_tax_amount: 8900, status: "active", next_billing_date: "2026-12-29T00:00:00Z" },
      };
    },
    async changePlan() { changeCalls += 1; return {}; },
  };
  const app = await start(paymentConfig(), { payments });
  try {
    const token = await desktopSignIn(app, "price@example.com");
    const account = app.store.accountByEmail("price@example.com");
    app.store.updatePlan(account.id, { tier: "pro", status: "active", expiresAt: Date.now() + 20 * 86_400_000 });
    app.store.upsertPaymentSubscription({
      accountId: account.id,
      customerId: "cus_123",
      subscriptionId: "sub_123",
      productId: "pdt_pro",
      status: "active",
      nextBillingAt: Date.now() + 20 * 86_400_000,
    });
    const preview = await call(app.base, "POST", "/api/cloud/desktop/upgrade/preview", { plan: "max", source: "app_settings" }, token);
    const refused = await call(app.base, "POST", "/api/cloud/desktop/upgrade", {
      plan: "max",
      source: "app_settings",
      confirmation: preview.body.confirmation,
    }, token);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, "price_changed");
    assert.equal(changeCalls, 0);
    assert.equal(app.store.accountById(account.id).plan_tier, "pro");
    assert.equal(app.store.paymentSubscription(account.id).product_id, "pdt_pro");
  } finally {
    app.server.close();
    app.store.close();
  }
});

test("checkout only activates after a signed Dodo subscription webhook, and renewal can be cancelled and kept", async () => {
  const webhookSecret = `whsec_${Buffer.from("test-webhook-secret").toString("base64")}`;
  const cfg = paymentConfig();
  cfg.dodo.webhookKey = webhookSecret;
  const calls = [];
  const payments = {
    async createCheckout(input) {
      calls.push(["checkout", input]);
      return { session_id: "cs_test_123", checkout_url: "https://test.checkout.dodopayments.com/session/cs_test_123" };
    },
    async updateSubscription(subscriptionId, input) {
      calls.push(["update", subscriptionId, input]);
      return {
        subscription_id: subscriptionId,
        customer: { customer_id: "cus_123" },
        product_id: "pdt_pro",
        status: "active",
        cancel_at_next_billing_date: input.cancel_at_next_billing_date,
        next_billing_date: "2026-12-29T00:00:00Z",
      };
    },
  };
  const app = await start(cfg, { payments });
  try {
    const token = await desktopSignIn(app, "buyer@example.com");
    const account = app.store.accountByEmail("buyer@example.com");
    assert.equal(account.plan_status, "none");

    const checkout = await call(app.base, "POST", "/api/cloud/desktop/checkout", { plan: "pro", source: "app_settings" }, token);
    assert.equal(checkout.status, 200);
    assert.equal(checkout.body.url, "https://test.checkout.dodopayments.com/session/cs_test_123");
    assert.equal(calls[0][1].metadata.lunabot_account_id, account.id);
    assert.equal(app.store.accountById(account.id).plan_status, "none");

    const event = {
      business_id: "bus_test",
      type: "subscription.active",
      timestamp: new Date().toISOString(),
      data: {
        payload_type: "Subscription",
        subscription_id: "sub_123",
        customer: { customer_id: "cus_123", email: "buyer@example.com" },
        product_id: "pdt_pro",
        status: "active",
        cancel_at_next_billing_date: false,
        next_billing_date: "2026-12-29T00:00:00Z",
        metadata: {
          lunabot_account_id: account.id,
          lunabot_checkout_id: checkout.body.url ? app.store.checkoutByProviderSession("cs_test_123").id : "",
        },
      },
    };
    const signed = signedDodoWebhook(event, webhookSecret);
    const webhook = await fetch(`${app.base}/api/cloud/webhooks/dodo`, {
      method: "POST",
      headers: { "content-type": "application/json", ...signed.headers },
      body: signed.raw,
    });
    assert.equal(webhook.status, 200);
    assert.equal((await webhook.json()).ok, true);
    assert.equal(app.store.accountById(account.id).plan_tier, "pro");
    assert.equal(app.store.accountById(account.id).plan_status, "active");
    assert.equal(app.store.paymentSubscription(account.id).subscription_id, "sub_123");
    assert.equal(app.store.checkoutByProviderSession("cs_test_123").status, "complete");

    const duplicate = await fetch(`${app.base}/api/cloud/webhooks/dodo`, {
      method: "POST",
      headers: { "content-type": "application/json", ...signed.headers },
      body: signed.raw,
    });
    assert.equal((await duplicate.json()).duplicate, true);

    app.store.insertCloud({ id: "cloud_main", accountId: account.id, name: "Main", status: "ready", role: "owner", tier: "pro" });
    const cancel = await call(app.base, "POST", "/api/cloud/desktop/clouds/cloud_main/cancel", {}, token);
    assert.equal(cancel.status, 200);
    assert.equal(cancel.body.cloud.cancelAtPeriodEnd, true);
    assert.equal(app.store.paymentSubscription(account.id).cancel_at_period_end, 1);

    const keep = await call(app.base, "POST", "/api/cloud/desktop/clouds/cloud_main/keep", {}, token);
    assert.equal(keep.status, 200);
    assert.equal(keep.body.cloud.cancelAtPeriodEnd, false);
    assert.equal(app.store.paymentSubscription(account.id).cancel_at_period_end, 0);

    const pastDueEvent = {
      ...event,
      type: "subscription.past_due",
      data: { ...event.data, status: "past_due", past_due_ends_at: "2026-12-20T00:00:00Z" },
    };
    const pastDueSigned = signedDodoWebhook(pastDueEvent, webhookSecret);
    const pastDue = await fetch(`${app.base}/api/cloud/webhooks/dodo`, {
      method: "POST",
      headers: { "content-type": "application/json", ...pastDueSigned.headers },
      body: pastDueSigned.raw,
    });
    assert.equal(pastDue.status, 200);
    assert.equal(app.store.accountById(account.id).plan_status, "active");
    assert.equal(Number(app.store.accountById(account.id).plan_expires_at), Date.parse("2026-12-20T00:00:00Z"));

    const duplicateCheckout = await call(app.base, "POST", "/api/cloud/desktop/checkout", { plan: "max", source: "app_settings" }, token);
    assert.equal(duplicateCheckout.status, 409);
    assert.equal(duplicateCheckout.body.error, "already_subscribed");

    const forged = await call(app.base, "POST", "/api/cloud/webhooks/dodo", event, null, { ...signed.headers, "webhook-signature": "v1,invalid" });
    assert.equal(forged.status, 401);
  } finally {
    app.server.close();
    app.store.close();
  }
});

test("control plane creates installations and mints a relay token the relay key verifies", async () => {
  const app = await start(config());
  try {
    const startResponse = await call(app.base, "POST", "/api/auth/email-otp/send-verification-otp", {
      email: "relay@example.com",
      type: "sign-in",
    });
    if (startResponse.status !== 200) process.stderr.write(`control start: ${JSON.stringify(startResponse.body)}\n`);
    assert.equal(startResponse.status, 200);
    const code = app.codes.at(-1).code;

    const signIn = await call(app.base, "POST", "/api/auth/sign-in/email-otp", {
      email: "relay@example.com",
      otp: code,
      name: "relay",
    });
    assert.equal(signIn.status, 200);
    const accountToken = signIn.headers.get("set-auth-token");
    assert.match(accountToken, /^cps_/);

    const me = await call(app.base, "GET", "/v1/me", undefined, accountToken);
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, "relay@example.com");

    const installation = await call(app.base, "POST", "/v1/installations", {
      clientInstanceId: "3f7c9a2e-0f1d-4b7a-9a1e-2d3c4b5a6f70",
      name: "Relay Mac",
      platform: "darwin",
      appVersion: "2.0.0",
      kind: "desktop",
    }, accountToken);
    assert.equal(installation.status, 201);
    assert.match(installation.body.credential, /^omb_install_[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/);

    const endpoint = await call(app.base, "POST", "/v1/installations/self/endpoint", {}, installation.body.credential);
    assert.equal(endpoint.status, 409);
    assert.equal(endpoint.body.error, "relay_capable");
    assert.equal(endpoint.body.tunnel, "retired");

    const grant = await call(app.base, "POST", "/v1/installations/self/relay-token", {
      appVersion: "2.0.0",
      devices: { e2e: true, legacy: 0 },
    }, installation.body.credential);
    assert.equal(grant.status, 200);
    assert.deepEqual(grant.body.nodes, ["cloud.dexai.vip"]);
    assert.match(grant.body.hostId, /^[A-Za-z0-9_-]{22}$/);

    const [body, signature] = grant.body.token.split(".");
    const publicKey = createPublicKey({
      key: { kty: "OKP", crv: "Ed25519", x: relaySigningKey(app.config.relaySeed).publicKey },
      format: "jwk",
    });
    assert.equal(verify(null, Buffer.from(body, "ascii"), publicKey, Buffer.from(signature, "base64url")), true);
    const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    assert.equal(claims.v, 1);
    assert.equal(claims.hid, grant.body.hostId);
    assert.equal(claims.exp - claims.iat, 12 * 3600);

    // A second token keeps the same identity: a paired phone pins the
    // descriptor's `h` and keeps dialling it, so a fresh one would leave it at
    // the relay's 4404 while both ends are online.
    const renewed = await call(app.base, "POST", "/v1/installations/self/relay-token", {
      appVersion: "2.0.0",
      devices: { e2e: true, legacy: 0 },
    }, installation.body.credential);
    assert.equal(renewed.status, 200);
    assert.equal(renewed.body.hostId, grant.body.hostId);
    const renewedClaims = JSON.parse(Buffer.from(renewed.body.token.split(".")[0], "base64url").toString("utf8"));
    assert.equal(renewedClaims.hid, grant.body.hostId);

    // The refresh doubles as the desktop's heartbeat: the account page shows
    // the version that last rang home, not the one that registered. A report
    // refreshes it; an absent report leaves the stored one alone.
    const listed = await call(app.base, "GET", "/v1/installations", undefined, accountToken);
    assert.equal(listed.body.installations.find((row) => row.id === installation.body.installation.id).appVersion, "2.0.0");
    const upgraded = await call(app.base, "POST", "/v1/installations/self/relay-token", {
      appVersion: "2.1.7",
      devices: { e2e: true, legacy: 0 },
    }, installation.body.credential);
    assert.equal(upgraded.status, 200);
    const afterUpgrade = await call(app.base, "GET", "/v1/installations", undefined, accountToken);
    assert.equal(afterUpgrade.body.installations.find((row) => row.id === installation.body.installation.id).appVersion, "2.1.7");
    const silent = await call(app.base, "POST", "/v1/installations/self/relay-token", {
      devices: { e2e: true, legacy: 0 },
    }, installation.body.credential);
    assert.equal(silent.status, 200);
    const afterSilent = await call(app.base, "GET", "/v1/installations", undefined, accountToken);
    assert.equal(afterSilent.body.installations.find((row) => row.id === installation.body.installation.id).appVersion, "2.1.7");
  } finally {
    app.server.close();
    app.store.close();
  }
});

test("healthz names the control plane", async () => {
  const app = await start(config());
  try {
    const health = await call(app.base, "GET", "/healthz");
    assert.equal(health.status, 200);
    assert.equal(health.body.service, "lunabot-control-plane");
  } finally {
    app.server.close();
    app.store.close();
  }
});

test("the Cloud serves docs, feedback and the download page instead of a private repository", async () => {
  const app = await start(config());
  try {
    const docs = await call(app.base, "GET", "/docs");
    assert.equal(docs.status, 200);
    assert.match(String(docs.body), /疑难解答/);
    assert.match(String(docs.body), /id="permissions"/);
    assert.match(String(docs.body), /id="self-hosting"/);
    assert.equal((await call(app.base, "GET", "/help")).status, 200);
    assert.equal((await call(app.base, "GET", "/docs/troubleshooting")).status, 200);
    assert.equal((await call(app.base, "GET", "/feedback")).status, 200);
    assert.equal((await call(app.base, "GET", "/issues")).status, 200);
    const download = await call(app.base, "GET", "/download");
    assert.equal(download.status, 200);
    assert.match(String(download.body), /\/download\/lunabot\.apk/);
    assert.match(String(download.body), /com\.lunabot\.companion/);
    assert.doesNotMatch(String(download.body), /com\.dexbot\.companion/);
    assert.doesNotMatch(String(download.body), /github\.com\/liguan-89/);
    const legacyApk = await fetch(`${app.base}/download/dexbot.apk?v=20108`, { redirect: "manual" });
    assert.equal(legacyApk.status, 303);
    assert.equal(legacyApk.headers.get("location"), "/download/lunabot.apk?v=20108");
  } finally {
    app.server.close();
    app.store.close();
  }
});

test("a bug report is stored, answered with 201, and its status is scoped to the install that sent it", async () => {
  const app = await start(config());
  try {
    const sent = await call(app.base, "POST", "/api/bug-reports", {
      installId: "install-abc123",
      source: "bot",
      description: "@devs the calendar never syncs",
      appVersion: "2.0.0",
      platform: "darwin",
      diagnostics: "## Server warnings\nnone",
    });
    assert.equal(sent.status, 201);
    assert.match(sent.body.id, /^[A-Za-z0-9_-]{1,64}$/);

    const status = await call(app.base, "POST", "/api/bug-reports/status", { installId: "install-abc123", ids: [sent.body.id, "br_missing"] });
    assert.equal(status.status, 200);
    assert.deepEqual(status.body.reports, [
      { id: sent.body.id, status: "received", fixedIn: null },
      { id: "br_missing", status: "unknown", fixedIn: null },
    ]);
    assert.equal(status.body.notify, true);

    const other = await call(app.base, "POST", "/api/bug-reports/status", { installId: "install-other", ids: [sent.body.id] });
    assert.equal(other.body.reports[0].status, "unknown");

    const invalid = await call(app.base, "POST", "/api/bug-reports", { installId: "bad id", description: "x" });
    assert.equal(invalid.status, 400);
  } finally {
    app.server.close();
    app.store.close();
  }
});

test("an admin reads reports and marks one fixed, which the sender then sees", async () => {
  const app = await start(loadConfig({
    LUNABOT_CLOUD_DB: ":memory:",
    LUNABOT_CLOUD_ORIGIN: "https://cloud.dexai.vip",
    LUNABOT_CLOUD_RELAY_TOKEN_SEED: b64u(randomBytes(32)),
    LUNABOT_CLOUD_DEV_CODES: "1",
    LUNABOT_CLOUD_PLAN_MODE: "pro",
    LUNABOT_CLOUD_ADMIN_EMAILS: "admin@example.com",
  }));
  try {
    const authorize = await call(app.base, "POST", "/api/cloud/desktop/authorize", { deviceName: "Admin Mac", platform: "darwin", appVersion: "2.0.0" });
    const approval = await call(app.base, "POST", "/api/cloud/desktop/approve/start", { userCode: authorize.body.userCode, email: "admin@example.com" });
    await call(app.base, "POST", "/api/cloud/desktop/approve/verify", { userCode: authorize.body.userCode, attempt: approval.body.attempt, code: app.codes.at(-1).code });
    const token = await call(app.base, "POST", "/api/cloud/desktop/token", { deviceCode: authorize.body.deviceCode });
    assert.equal(token.status, 200);

    const sent = await call(app.base, "POST", "/api/bug-reports", { installId: "install-abc123", source: "web", description: "something broke" });
    assert.equal(sent.status, 201);

    const list = await call(app.base, "GET", "/api/cloud/desktop/admin/bug-reports", undefined, token.body.accessToken);
    assert.equal(list.status, 200);
    assert.equal(list.body.reports[0].id, sent.body.id);

    const fixed = await call(app.base, "POST", `/api/cloud/desktop/admin/bug-reports/${sent.body.id}/fixed`, { fixedIn: "2.0.1" }, token.body.accessToken);
    assert.equal(fixed.status, 200);
    assert.equal(fixed.body.status, "fixed");

    const status = await call(app.base, "POST", "/api/bug-reports/status", { installId: "install-abc123", ids: [sent.body.id] });
    assert.deepEqual(status.body.reports[0], { id: sent.body.id, status: "fixed", fixedIn: "2.0.1" });
  } finally {
    app.server.close();
    app.store.close();
  }
});

test("the defaults name Luna Bot's own image and update manifest", async () => {
  const defaults = config();
  assert.equal(defaults.cloudImage, "lunabot-cloud-home:local");
  const overridden = loadConfig({
    LUNABOT_CLOUD_ORIGIN: "https://cloud.dexai.vip",
    LUNABOT_CLOUD_RELAY_TOKEN_SEED: b64u(randomBytes(32)),
    LUNABOT_CLOUD_CLOUD_IMAGE: "example.invalid/cloud-home:test",
    LUNABOT_CLOUD_LATEST_VERSION: "9.8.7",
  });
  assert.equal(overridden.cloudImage, "example.invalid/cloud-home:test");
  // The default node is one this deployment actually serves the relay on. A bare `relayN.dexai.vip` needs its own
  // Caddy site block; without one the TLS handshake fails and every grant is useless.
  assert.deepEqual(defaults.relayNodes, ["cloud.dexai.vip"]);

  const app = await start(overridden);
  try {
    const manifest = await call(app.base, "GET", "/update.json");
    assert.equal(manifest.status, 200);
    assert.equal(manifest.body.versionName, "9.8.7");
    assert.match(String(manifest.body.notes), /^Luna Bot 9\.8\.7 · /);
    assert.doesNotMatch(String(manifest.body.notes), /DEX BOT/);
  } finally {
    app.server.close();
    app.store.close();
  }
});

test("the bundled OG card is served at /og.png", async () => {
  const app = await start(config());
  try {
    const response = await fetch(`${app.base}/og.png`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/png");
    const body = new Uint8Array(await response.arrayBuffer());
    assert.ok(body.length > 1000);
    assert.deepEqual(Array.from(body.slice(1, 4)), [0x50, 0x4e, 0x47]);
    const missing = await fetch(`${app.base}/og.png`, { method: "HEAD" });
    assert.equal(missing.status, 200);
  } finally {
    app.server.close();
    app.store.close();
  }
});

test("a signed-in phone asks a computer to connect and the computer answers with a pairing link", async () => {
  const app = await start(config());
  try {
    const signIn = await call(app.base, "POST", "/api/auth/email-otp/send-verification-otp", {
      email: "owner@example.com",
      type: "sign-in",
    });
    assert.equal(signIn.status, 200);
    const verify = await call(app.base, "POST", "/api/auth/sign-in/email-otp", {
      email: "owner@example.com",
      otp: app.codes.at(-1).code,
      name: "owner",
    });
    assert.equal(verify.status, 200);
    const accountToken = verify.headers.get("set-auth-token");

    const created = await call(app.base, "POST", "/v1/installations", {
      clientInstanceId: "9d1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b",
      name: "Studio Mac",
      platform: "darwin",
      appVersion: "2.1.0",
      kind: "desktop",
    }, accountToken);
    assert.equal(created.status, 201);
    const installationId = created.body.installation.id;
    const credential = created.body.credential;

    const listed = await call(app.base, "GET", "/v1/installations", undefined, accountToken);
    assert.equal(listed.status, 200);
    assert.equal(listed.body.installations[0].name, "Studio Mac");
    assert.equal(listed.body.installations[0].online, true);
    // The phone tells a computer it can ask from one it cannot by `kind`: the
    // account lists every installation, the phone's own included.
    assert.equal(listed.body.installations[0].kind, "desktop");
    assert.equal(listed.body.installations[0].clientInstanceId, "9d1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b");

    const asked = await call(app.base, "POST", `/v1/installations/${installationId}/pair-requests`, { deviceName: "OnePlus 15T" }, accountToken);
    assert.equal(asked.status, 201);
    const requestId = asked.body.requestId;
    assert.match(requestId, /^[0-9a-f-]{36}$/);

    const waiting = await call(app.base, "GET", "/v1/installations/self/pair-requests", undefined, credential);
    assert.equal(waiting.status, 200);
    assert.equal(waiting.body.requests.length, 1);
    assert.equal(waiting.body.requests[0].deviceName, "OnePlus 15T");

    const stillPending = await call(app.base, "GET", `/v1/installations/${installationId}/pair-requests/${requestId}`, undefined, accountToken);
    assert.equal(stillPending.status, 200);
    assert.equal(stillPending.body.status, "pending");
    assert.equal(stillPending.body.link, undefined);

    const link = "lunabot://pair?address=192.168.10.120%3A8810&token=omb_pair_example";
    const allowed = await call(app.base, "POST", `/v1/installations/self/pair-requests/${requestId}`, { decision: "allow", link }, credential);
    assert.equal(allowed.status, 200);
    assert.equal(allowed.body.status, "allowed");

    const answered = await call(app.base, "GET", `/v1/installations/${installationId}/pair-requests/${requestId}`, undefined, accountToken);
    assert.equal(answered.status, 200);
    assert.equal(answered.body.status, "allowed");
    assert.equal(answered.body.link, link);

    // A second answer cannot rewrite an already-answered request.
    const again = await call(app.base, "POST", `/v1/installations/self/pair-requests/${requestId}`, { decision: "deny" }, credential);
    assert.equal(again.status, 409);

    // Another account neither sees the computer nor its request.
    await call(app.base, "POST", "/api/auth/email-otp/send-verification-otp", { email: "stranger@example.com", type: "sign-in" });
    const strangerVerify = await call(app.base, "POST", "/api/auth/sign-in/email-otp", {
      email: "stranger@example.com",
      otp: app.codes.at(-1).code,
      name: "stranger",
    });
    const strangerToken = strangerVerify.headers.get("set-auth-token");
    const peek = await call(app.base, "GET", `/v1/installations/${installationId}/pair-requests/${requestId}`, undefined, strangerToken);
    assert.equal(peek.status, 404);
    const askForeign = await call(app.base, "POST", `/v1/installations/${installationId}/pair-requests`, { deviceName: "x" }, strangerToken);
    assert.equal(askForeign.status, 404);

    // A decline is terminal and carries no link.
    const denied = await call(app.base, "POST", `/v1/installations/${installationId}/pair-requests`, { deviceName: "Old phone" }, accountToken);
    await call(app.base, "POST", `/v1/installations/self/pair-requests/${denied.body.requestId}`, { decision: "deny" }, credential);
    const denial = await call(app.base, "GET", `/v1/installations/${installationId}/pair-requests/${denied.body.requestId}`, undefined, accountToken);
    assert.equal(denial.body.status, "denied");
    assert.equal(denial.body.link, undefined);

    // The phone can drop the record itself, which is what 我的电脑's 移除 does.
    // Its own credential dies with the row: the desktop must sign in again.
    const removed = await call(app.base, "DELETE", `/v1/installations/${installationId}`, undefined, accountToken);
    assert.equal(removed.status, 200);
    const afterRemoval = await call(app.base, "GET", "/v1/installations", undefined, accountToken);
    assert.equal(afterRemoval.body.installations.some((item) => item.id === installationId), false);
    const orphaned = await call(app.base, "GET", "/v1/installations/self", undefined, credential);
    assert.equal(orphaned.status, 401);

    // Another account's id is a no-op rather than an error: the route is scoped
    // by account, and a 404 there would confirm which ids exist.
    const foreign = await call(app.base, "DELETE", `/v1/installations/${installationId}`, undefined, strangerToken);
    assert.equal(foreign.status, 200);
  } finally {
    app.server.close();
    app.store.close();
  }
});

test("a signed-in phone reports it is still here, and silent ones are swept", async () => {
  const app = await start(config());
  try {
    await call(app.base, "POST", "/api/auth/email-otp/send-verification-otp", { email: "owner@example.com", type: "sign-in" });
    const verify = await call(app.base, "POST", "/api/auth/sign-in/email-otp", {
      email: "owner@example.com",
      otp: app.codes.at(-1).code,
      name: "owner",
    });
    const accountToken = verify.headers.get("set-auth-token");

    // A phone registers at sign-in and never gets an installation credential:
    // it authenticates with the account session.
    const phone = await call(app.base, "POST", "/v1/installations", {
      clientInstanceId: "a1b2c3d4-0000-4000-8000-000000000001",
      name: "OnePlus",
      platform: "android",
      appVersion: "2.1.3",
      kind: "phone",
    }, accountToken);
    assert.equal(phone.status, 201);
    const phoneId = phone.body.installation.id;
    const phoneCredential = phone.body.credential;

    // Presence refreshes the row in place — same id, newer clock, no credential.
    app.store.db.prepare("UPDATE installations SET last_seen_at = ? WHERE id = ?").run(1, phoneId);
    const presence = await call(app.base, "POST", "/v1/installations/self/presence", {
      clientInstanceId: "a1b2c3d4-0000-4000-8000-000000000001",
      name: "OnePlus",
      appVersion: "2.1.4",
    }, accountToken);
    assert.equal(presence.status, 200);
    assert.equal(presence.body.installation.id, phoneId);
    assert.equal(presence.body.installation.kind, "phone");
    assert.equal(presence.body.installation.appVersion, "2.1.4");
    assert.equal(presence.body.credential, undefined);
    const seen = app.store.db.prepare("SELECT last_seen_at FROM installations WHERE id = ?").get(phoneId);
    assert.ok(Number(seen.last_seen_at) > 1);

    // A swept row comes back when the phone reports again, still as a phone.
    const swept = await call(app.base, "POST", "/v1/installations/self/presence", {
      clientInstanceId: "a1b2c3d4-0000-4000-8000-000000000002",
      name: "Spare phone",
      platform: "android",
      appVersion: "2.1.3",
    }, accountToken);
    assert.equal(swept.status, 200);
    assert.equal(swept.body.installation.kind, "phone");

    // The sweep removes phones that stopped reporting — and only those.
    const desktop = await call(app.base, "POST", "/v1/installations", {
      clientInstanceId: "a1b2c3d4-0000-4000-8000-000000000003",
      name: "Studio Mac",
      platform: "darwin",
      appVersion: "2.1.3",
      kind: "desktop",
    }, accountToken);
    const desktopId = desktop.body.installation.id;
    const week = 7 * 24 * 60 * 60_000;
    const stale = Date.now() - week - 60_000;
    app.store.db.prepare("UPDATE installations SET last_seen_at = ? WHERE id IN (?, ?)").run(stale, phoneId, desktopId);
    // A pending request on the stale row must not outlive it.
    const waiting = await call(app.base, "POST", `/v1/installations/${phoneId}/pair-requests`, { deviceName: "ipad" }, accountToken);
    assert.equal(waiting.status, 201);

    const dropped = app.store.purgeStalePhones(Date.now() - week);
    assert.equal(dropped, 1, "the silent phone goes; the desktop beside it stays");
    const left = app.store.installationsFor(app.store.db.prepare("SELECT account_id FROM installations WHERE id = ?").get(desktopId).account_id);
    assert.deepEqual(left.map((row) => row.id).sort(), [desktopId, swept.body.installation.id].sort());
    // The desktop keeps working; the swept phone's credential is revoked.
    const desktopStill = await call(app.base, "GET", "/v1/installations/self", undefined, desktop.body.credential);
    assert.equal(desktopStill.status, 200);
    const phoneGone = await call(app.base, "GET", "/v1/installations/self", undefined, phoneCredential);
    assert.equal(phoneGone.status, 401);
    const requestGone = app.store.pairRequest(waiting.body.requestId);
    assert.equal(requestGone, null);
  } finally {
    app.server.close();
    app.store.close();
  }
});
