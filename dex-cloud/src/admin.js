import { grantFor, planActive, sessionPayload } from "./accounts.js";
import { dodoConfigured } from "./config.js";
import {
  cleanDeviceName,
  cleanEmail,
  cleanPlatform,
  cleanVersion,
  hmacHex,
  isCloudId,
  newUserCode,
  randomBytesB64u,
  sha256Hex,
} from "./crypto.js";
import {
  CHECKOUT_SOURCES,
  PLANS,
  UPGRADE_SOURCES,
  grantSession,
  publicConfig,
  rateLimit,
  sendOtp,
  sessions,
  validPlan,
  verifyOtp,
} from "./helpers.js";
import { HttpError, json } from "./http.js";
import { isoMs, verifyDodoWebhook } from "./payments.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEVICE_CODE_TTL_S = 900;
const CHECKOUT_TTL_MS = 30 * 60 * 1000;
const CONSENT_STATUSES = new Set(["opted_in", "declined", "withdrawn"]);
const CONSENT_VERSION = /^[0-9a-z][0-9a-z.-]{0,39}$/;
const CONSENT_RECEIPT = /^[A-Za-z0-9_-]{43}$/;
const CONSENT_INSTALL_ID = /^[A-Za-z0-9._:-]{1,128}$/;
const UPGRADE_TIERS = new Set(["starter", "personal", "pro", "max"]);

const routes = [];
const route = (method, pattern, handler) => routes.push({ method, pattern, handler });

/** A paid account with no Cloud gets its first one on sign-in, as the desktop's setup card expects. Once only;
 * a failed first attempt is not retried behind the person's back. */
function ensureDefaultCloud(ctx, account) {
  if (!account || !ctx.provisioner || account.plan_status !== "active" || Number(account.plan_expires_at) <= Date.now()) return;
  const live = ctx.store.cloudsFor(account.id).filter((cloud) => cloud.status !== "ended");
  if (live.length || !ctx.store.claimAutoCloud(account.id)) return;
  void ctx.provisioner.create({ accountId: account.id, tier: account.plan_tier, name: "My Cloud", color: "blue" })
    .catch((error) => ctx.log(`auto cloud for ${account.id} failed: ${error?.message ?? error}`));
}

export async function handleAdmin(ctx) {
  for (const entry of routes) {
    if (entry.method !== ctx.method) continue;
    const match = typeof entry.pattern === "string" ? (ctx.path === entry.pattern ? [] : null) : ctx.path.match(entry.pattern);
    if (!match) continue;
    await entry.handler(ctx, match);
    return true;
  }
  return false;
}

route("POST", "/api/cloud/desktop/authorize", async (ctx) => {
  const name = cleanDeviceName(ctx.body.deviceName);
  const platform = cleanPlatform(ctx.body.platform);
  const appVersion = cleanVersion(ctx.body.appVersion);
  if (!name || !platform) throw new HttpError(400, "invalid_request");
  rateLimit(ctx, ctx.limits.authorizeIp, `authorize:${ctx.ip}`);
  const deviceCode = randomBytesB64u(32);
  const userCode = newUserCode();
  ctx.store.insertDeviceCode({
    codeHash: sha256Hex(deviceCode),
    userCode,
    deviceName: name,
    platform,
    appVersion,
    expiresAt: Date.now() + DEVICE_CODE_TTL_S * 1000,
  });
  json(ctx.res, 200, {
    cloudContractVersion: 1,
    deviceCode,
    userCode,
    verificationUriComplete: `${ctx.config.origin}/cloud/desktop?code=${encodeURIComponent(userCode)}`,
    expiresIn: DEVICE_CODE_TTL_S,
    interval: 5,
  });
});

route("POST", "/api/cloud/desktop/token", async (ctx) => {
  const deviceCode = ctx.body.deviceCode;
  if (typeof deviceCode !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(deviceCode)) throw new HttpError(400, "invalid_grant");
  rateLimit(ctx, ctx.limits.tokenIp, `token:${ctx.ip}`);
  const row = ctx.store.deviceCodeByHash(sha256Hex(deviceCode));
  if (!row || Number(row.expires_at) <= Date.now()) throw new HttpError(400, "expired_token");
  if (row.redeemed_at) throw new HttpError(400, "invalid_grant");
  if (!row.approved_at) throw new HttpError(400, "authorization_pending");
  const account = ctx.store.accountById(row.account_id);
  if (!account) throw new HttpError(400, "invalid_grant");
  const session = grantSession(ctx, account, row.device_name, row.platform, row.app_version);
  ctx.store.redeemDeviceCode(row.code_hash);
  ensureDefaultCloud(ctx, account);
  json(ctx.res, 200, grantFor(account, session.deviceId, { token: session.token, expiresAt: session.expiresAt }));
});

route("GET", "/api/cloud/desktop/session", async (ctx) => {
  const session = sessions(ctx);
  ensureDefaultCloud(ctx, ctx.store.accountById(session.account_id));
  json(ctx.res, 200, sessionPayload(ctx.store, ctx.config, session));
});

route("DELETE", "/api/cloud/desktop/session", async (ctx) => {
  const session = sessions(ctx);
  ctx.store.revokeSession(session.token_hash);
  json(ctx.res, 200, {});
});

route("POST", "/api/cloud/app/sign-in/start", async (ctx) => {
  const email = cleanEmail(ctx.body.email);
  const deviceName = cleanDeviceName(ctx.body.deviceName);
  const platform = cleanPlatform(ctx.body.platform);
  const appVersion = cleanVersion(ctx.body.appVersion);
  if (!email || !deviceName || !platform) throw new HttpError(400, "invalid_request");
  const attempt = await sendOtp(ctx, { email, purpose: "admin", deviceName, platform, appVersion });
  json(ctx.res, 200, {
    cloudContractVersion: 1,
    attempt,
    expiresIn: ctx.config.otpTtlSeconds,
    resendAfter: ctx.config.otpResendSeconds,
    signupOpen: ctx.config.signupOpen,
  });
});

route("POST", "/api/cloud/app/sign-in/verify", async (ctx) => {
  const { account, row } = await verifyOtp(ctx, { attempt: ctx.body.attempt, code: ctx.body.code, purpose: "admin" });
  const session = grantSession(ctx, account, row.device_name, row.platform, row.app_version);
  ensureDefaultCloud(ctx, account);
  json(ctx.res, 200, grantFor(account, session.deviceId, { token: session.token, expiresAt: session.expiresAt }));
});

route("POST", "/api/cloud/desktop/approve/start", async (ctx) => {
  const userCode = String(ctx.body.userCode ?? "").trim().toUpperCase();
  if (!/^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(userCode)) throw new HttpError(400, "invalid_request");
  const deviceCode = ctx.store.deviceCodeByUserCode(userCode);
  if (!deviceCode) throw new HttpError(404, "not_found");
  if (deviceCode.approved_at) throw new HttpError(409, "already_approved");
  if (Number(deviceCode.expires_at) <= Date.now()) throw new HttpError(410, "expired");
  const attempt = await sendOtp(ctx, { email: ctx.body.email, purpose: "approval", userCode });
  json(ctx.res, 200, { attempt });
});

route("POST", "/api/cloud/desktop/approve/verify", async (ctx) => {
  const { account, row } = await verifyOtp(ctx, { attempt: ctx.body.attempt, code: ctx.body.code, purpose: "approval" });
  const deviceCode = row.user_code ? ctx.store.deviceCodeByUserCode(row.user_code) : null;
  if (!deviceCode) throw new HttpError(404, "not_found");
  if (Number(deviceCode.expires_at) <= Date.now()) throw new HttpError(410, "expired");
  ctx.store.approveDeviceCode(deviceCode.code_hash, account.id);
  json(ctx.res, 200, { ok: true });
});

route("GET", "/api/public/config", async (ctx) => {
  json(ctx.res, 200, publicConfig(ctx.config));
});

async function attachDodoCheckout(ctx, checkout, accountId, email) {
  requirePayments(ctx);
  const productId = ctx.config.dodo.productIds[checkout.plan];
  if (!productId) throw new HttpError(503, "temporarily_unavailable");
  const input = {
    product_cart: [{ product_id: productId, quantity: 1 }],
    customer: { email },
    return_url: `${ctx.config.origin}/cloud/return`,
    metadata: {
      lunabot_account_id: accountId,
      lunabot_checkout_id: checkout.id,
      lunabot_source: checkout.source,
    },
    ...(ctx.config.dodo.trialDays > 0 ? { subscription_data: { trial_period_days: ctx.config.dodo.trialDays } } : {}),
  };
  let session;
  try {
    session = await ctx.payments.createCheckout(input, checkout.id);
  } catch (error) {
    throw paymentFailure(error);
  }
  let checkoutOrigin = null;
  try { checkoutOrigin = new URL(session?.checkout_url ?? "").origin; } catch {}
  const testMode = new URL(ctx.config.dodo.baseUrl).hostname.startsWith("test.");
  const expectedOrigin = testMode ? "https://test.checkout.dodopayments.com" : "https://checkout.dodopayments.com";
  if (checkoutOrigin !== expectedOrigin) throw new HttpError(502, "provider_error");
  ctx.store.setCheckoutProviderSession(checkout.id, session.session_id ?? null);
  ctx.store.setCheckoutCustomerEmail(checkout.id, email);
  return session.checkout_url;
}

route("POST", "/api/cloud/desktop/checkout", async (ctx) => {
  const session = sessions(ctx);
  const plan = ctx.body.plan;
  const source = String(ctx.body.source ?? "");
  if (!validPlan(plan)) throw new HttpError(400, "invalid_request");
  if (!CHECKOUT_SOURCES.has(source)) throw new HttpError(400, "invalid_request");
  rateLimit(ctx, ctx.limits.checkoutIp, `checkout:${ctx.ip}`);
  const existingSubscription = ctx.store.paymentSubscription(session.account_id);
  if (session.plan_status === "active" || ["active", "trialing"].includes(String(existingSubscription?.status ?? ""))) throw new HttpError(409, "already_subscribed");
  const checkout = ctx.store.insertCheckout({
    id: `co_${randomBytesB64u(16)}`,
    accountId: session.account_id,
    plan,
    source,
    expiresAt: Date.now() + CHECKOUT_TTL_MS,
  });
  const url = await attachDodoCheckout(ctx, checkout, session.account_id, session.account_email);
  json(ctx.res, 200, { cloudContractVersion: 1, url });
});

function requirePayments(ctx) {
  if (!dodoConfigured(ctx.config) || !ctx.payments) throw new HttpError(503, "temporarily_unavailable");
}

function tierForProduct(config, productId) {
  for (const [tier, id] of Object.entries(config.dodo?.productIds ?? {})) if (id === productId) return tier;
  return null;
}

function requireActivePlan(session) {
  if (!planActive(session)) throw new HttpError(403, "payment_required");
}

function subscriptionInUse(subscription) {
  const status = String(subscription?.status ?? "");
  if (["active", "trialing", "past_due", "on_hold", "paused"].includes(status)) return true;
  return status === "cancelled" && Number(subscription?.cancel_at_period_end) === 1 && Number(subscription?.next_billing_at) > Date.now();
}

function paymentSubscription(ctx, session) {
  const subscription = ctx.store.paymentSubscription(session.account_id);
  if (!subscription || !["active", "trialing"].includes(String(subscription.status))) throw new HttpError(409, "not_subscribed");
  return subscription;
}

function paymentFailure(error) {
  if (error?.status === 429) return new HttpError(429, "rate_limited", { retryAfter: 60 });
  if (error?.status === 402 || error?.code === "payment_failed") return new HttpError(402, "payment_failed");
  if (error?.status === 409 || error?.status === 422) return new HttpError(409, "plan_change_unavailable");
  return new HttpError(502, "plan_change_unavailable");
}

function subscriptionPlanUpdate(ctx, session, subscription) {
  const tier = tierForProduct(ctx.config, subscription.product_id);
  if (!tier) return;
  const nextBillingAt = isoMs(subscription.next_billing_date);
  ctx.store.upsertPaymentSubscription({
    accountId: session.account_id,
    customerId: subscription.customer?.customer_id ?? subscription.customer_id ?? "",
    subscriptionId: subscription.subscription_id,
    productId: subscription.product_id,
    status: subscription.status,
    cancelAtPeriodEnd: subscription.cancel_at_next_billing_date === true,
    nextBillingAt,
  });
  if (["active", "trialing"].includes(String(subscription.status))) {
    ctx.store.updatePlan(session.account_id, { tier, status: "active", expiresAt: nextBillingAt ?? Date.now() + 30 * DAY_MS });
  }
}

route("POST", "/api/cloud/desktop/upgrade/preview", async (ctx) => {
  const session = sessions(ctx);
  const plan = ctx.body.plan;
  if (!UPGRADE_TIERS.has(plan) || !UPGRADE_SOURCES.has(String(ctx.body.source ?? ""))) throw new HttpError(400, "invalid_request");
  requirePayments(ctx);
  rateLimit(ctx, ctx.limits.checkoutIp, `upgrade:${ctx.ip}`);
  const subscription = paymentSubscription(ctx, session);
  const productId = ctx.config.dodo.productIds[plan];
  if (!productId) throw new HttpError(503, "temporarily_unavailable");
  if (subscription.product_id === productId) throw new HttpError(409, "already_on_plan");
  let preview;
  try {
    preview = await ctx.payments.previewPlanChange(subscription.subscription_id, productId);
  } catch (error) {
    throw paymentFailure(error);
  }
  const summary = preview?.immediate_charge?.summary ?? {};
  const newPlan = preview?.new_plan ?? {};
  const price = Number(newPlan.recurring_pre_tax_amount);
  const chargeNow = Number(summary.total_amount);
  const tax = Number(summary.tax ?? 0);
  if (!Number.isSafeInteger(price) || price < 1 || !Number.isSafeInteger(chargeNow) || chargeNow < 0 || !Number.isSafeInteger(tax) || tax < 0 || summary.currency !== "USD") {
    throw new HttpError(502, "plan_change_unavailable");
  }
  const confirmation = randomBytesB64u(32);
  const expiresAt = Date.now() + 10 * 60_000;
  const nextBillingAt = isoMs(newPlan.next_billing_date);
  const trial = newPlan.status === "trialing";
  ctx.store.insertUpgradeConfirmation({
    id: confirmation,
    accountId: session.account_id,
    subscriptionId: subscription.subscription_id,
    tier: plan,
    productId,
    price,
    chargeNow,
    tax,
    currency: "USD",
    nextBillingAt,
    trial,
    expiresAt,
  });
  json(ctx.res, 200, {
    cloudContractVersion: 1,
    tier: plan,
    ...(tierForProduct(ctx.config, subscription.product_id) ? { from: tierForProduct(ctx.config, subscription.product_id) } : {}),
    trial,
    price,
    chargeNow,
    tax,
    currency: "USD",
    ...(nextBillingAt ? { nextBillingAt } : {}),
    confirmation,
    expiresAt,
  });
});

route("POST", "/api/cloud/desktop/upgrade", async (ctx) => {
  const session = sessions(ctx);
  const plan = ctx.body.plan;
  const confirmation = ctx.body.confirmation;
  if (!UPGRADE_TIERS.has(plan) || !UPGRADE_SOURCES.has(String(ctx.body.source ?? "")) || typeof confirmation !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(confirmation)) {
    throw new HttpError(400, "invalid_request");
  }
  requirePayments(ctx);
  rateLimit(ctx, ctx.limits.checkoutIp, `upgrade:${ctx.ip}`);
  const subscription = paymentSubscription(ctx, session);
  const agreed = ctx.store.upgradeConfirmation(confirmation);
  if (!agreed || agreed.account_id !== session.account_id || agreed.subscription_id !== subscription.subscription_id || agreed.tier !== plan || Number(agreed.expires_at) <= Date.now() || agreed.consumed_at) {
    throw new HttpError(409, "confirmation_required");
  }
  let recheck;
  try {
    recheck = await ctx.payments.previewPlanChange(subscription.subscription_id, agreed.product_id);
  } catch (error) {
    throw paymentFailure(error);
  }
  const currentCharge = Number(recheck?.immediate_charge?.summary?.total_amount);
  const currentPrice = Number(recheck?.new_plan?.recurring_pre_tax_amount);
  if (!Number.isSafeInteger(currentCharge) || !Number.isSafeInteger(currentPrice) || recheck?.immediate_charge?.summary?.currency !== "USD") {
    throw new HttpError(502, "plan_change_unavailable");
  }
  if (currentCharge > Number(agreed.charge_now) || currentPrice > Number(agreed.price)) throw new HttpError(409, "price_changed");
  if (!ctx.store.consumeUpgradeConfirmation(confirmation)) throw new HttpError(409, "confirmation_required");
  let changed;
  try {
    changed = await ctx.payments.changePlan(subscription.subscription_id, agreed.product_id, confirmation);
  } catch (error) {
    throw paymentFailure(error);
  }
  if (changed?.payment_link) throw new HttpError(409, "plan_change_unavailable");
  let current;
  try {
    current = await ctx.payments.getSubscription(subscription.subscription_id);
  } catch {
    current = null;
  }
  if (!current?.subscription_id) return json(ctx.res, 200, { cloudContractVersion: 1, status: "pending", tier: plan });
  subscriptionPlanUpdate(ctx, session, current);
  const status = current.product_id === agreed.product_id && ["active", "trialing"].includes(String(current.status)) ? "upgraded" : "pending";
  json(ctx.res, 200, { cloudContractVersion: 1, status, tier: plan });
});

const CANCEL_ANSWERS = new Set(["feature", "price", "setup", "broken", "later", "other"]);
const surveyText = (value) => {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text.length <= 2_000 ? text || null : undefined;
};

route("POST", "/api/cloud/desktop/feedback", async (ctx) => {
  const session = sessions(ctx);
  const cloudId = ctx.body.cloudId;
  const answer = ctx.body.answer;
  const expected = surveyText(ctx.body.expected);
  const improve = surveyText(ctx.body.improve);
  if (!isCloudId(cloudId) || !CANCEL_ANSWERS.has(answer) || expected === undefined || improve === undefined) throw new HttpError(400, "invalid_request");
  if (!ownCloud(ctx, session, cloudId)) throw new HttpError(404, "not_found");
  ctx.store.insertCloudFeedback({
    id: `fb_${randomBytesB64u(16)}`,
    accountId: session.account_id,
    cloudId,
    answer,
    expected,
    improve,
  });
  json(ctx.res, 200, {});
});

route("POST", "/api/cloud/desktop/room", async (ctx) => {
  const session = sessions(ctx);
  const offerId = ctx.body.id;
  if (ctx.body.answer !== "not_now" || (offerId !== undefined && (typeof offerId !== "string" || offerId.length > 64 || /[\p{Cc}]/u.test(offerId)))) {
    throw new HttpError(400, "invalid_request");
  }
  ctx.store.recordRoomAnswer(session.account_id, offerId ?? "", "not_now");
  json(ctx.res, 200, {});
});

route("POST", "/api/cloud/desktop/resize-now", async (ctx) => {
  sessions(ctx);
  throw new HttpError(503, "temporarily_unavailable");
});

route("POST", "/api/cloud/desktop/interest", async (ctx) => {
  const session = sessions(ctx);
  if (ctx.body.kind !== "another_cloud") throw new HttpError(400, "invalid_request");
  ctx.store.recordCloudInterest(session.account_id, "another_cloud");
  json(ctx.res, 200, { ok: true });
});

function ownCloud(ctx, session, id = null) {
  if (id) {
    if (!isCloudId(id)) return null;
    const cloud = ctx.store.cloud(id);
    return cloud && cloud.account_id === session.account_id && cloud.status !== "ended" ? cloud : null;
  }
  return ctx.store.cloudsFor(session.account_id).find((cloud) => cloud.role === "owner" && !cloud.team_id && cloud.status !== "ended") ?? null;
}

route("POST", "/api/cloud/desktop/wake", async (ctx) => {
  const session = sessions(ctx);
  requireActivePlan(session);
  const cloud = ownCloud(ctx, session);
  if (!cloud) throw new HttpError(404, "not_found");
  if (cloud.status === "ready") return json(ctx.res, 200, { state: "awake" });
  void ctx.provisioner.start(cloud).catch((error) => ctx.log(`wake ${cloud.id} failed: ${error?.message ?? error}`));
  json(ctx.res, 200, { state: "waking" });
});

route("POST", "/api/cloud/desktop/disk", async (ctx) => {
  const session = sessions(ctx);
  const cloud = ownCloud(ctx, session);
  if (!cloud) throw new HttpError(404, "not_found");
  const maxGb = Number(cloud.max_disk_gb || ctx.config.cloudMaxDiskGb);
  const current = Number(cloud.disk_gb || ctx.config.cloudDiskGb);
  const requested = Number(ctx.body.sizeGb);
  if (Number.isSafeInteger(requested) && requested >= current && requested <= maxGb) {
    ctx.store.updateCloud(cloud.id, { disk_gb: requested });
    return json(ctx.res, 200, { disk: { gb: requested, maxGb } });
  }
  json(ctx.res, 200, { disk: { gb: current, maxGb } });
});

route("POST", "/api/cloud/desktop/pairing", async (ctx) => {
  const session = sessions(ctx);
  requireActivePlan(session);
  const cloud = ownCloud(ctx, session, typeof ctx.body.cloudId === "string" ? ctx.body.cloudId : null);
  if (!cloud) throw new HttpError(404, "not_found");
  try {
    const grant = await ctx.provisioner.pairing(cloud);
    json(ctx.res, 200, { cloudContractVersion: 1, ...grant });
  } catch (error) {
    if (error?.code === "not_running") throw new HttpError(409, "not_running");
    ctx.log(`pairing ${cloud.id} failed: ${error?.message ?? error}`);
    throw new HttpError(502, "pairing_failed");
  }
});

route("POST", /^\/api\/cloud\/desktop\/teams\/[A-Za-z0-9._-]{1,128}\/pairing$/, async (ctx) => {
  sessions(ctx);
  throw new HttpError(404, "not_found");
});

route("POST", "/api/cloud/desktop/export", async (ctx) => {
  sessions(ctx);
  throw new HttpError(409, "notHeld");
});

route("POST", "/api/cloud/desktop/moved", async (ctx) => {
  sessions(ctx);
  throw new HttpError(404, "not_found");
});

route("POST", "/api/cloud/desktop/kept", async (ctx) => {
  sessions(ctx);
  throw new HttpError(404, "not_found");
});

route("POST", "/api/cloud/desktop/moved-to", async (ctx) => {
  sessions(ctx);
  throw new HttpError(404, "not_found");
});

route("POST", "/api/cloud/desktop/move-status", async (ctx) => {
  sessions(ctx);
  throw new HttpError(404, "not_found");
});

route("POST", "/api/cloud/desktop/services/x", async (ctx) => {
  sessions(ctx);
  throw new HttpError(404, "not_offered");
});

route("GET", "/api/cloud/desktop/updates-consent", async (ctx) => {
  const session = sessions(ctx);
  const consent = ctx.store.consent(session.account_id);
  json(ctx.res, 200, {
    cloudContractVersion: 1,
    consent: consent ? { status: consent.status, textVersion: consent.text_version } : null,
  });
});

route("POST", "/api/cloud/desktop/updates-consent", async (ctx) => {
  const session = sessions(ctx);
  const status = ctx.body.status;
  const textVersion = ctx.body.textVersion;
  if (!CONSENT_STATUSES.has(status) || typeof textVersion !== "string" || !CONSENT_VERSION.test(textVersion)) {
    throw new HttpError(400, "invalid_request");
  }
  ctx.store.setConsent(session.account_id, status, textVersion);
  json(ctx.res, 200, { cloudContractVersion: 1, consent: { status, textVersion } });
});

route("POST", "/api/updates-consent", async (ctx) => {
  rateLimit(ctx, ctx.limits.bugIp, `updates-consent:${ctx.ip}`);
  const status = ctx.body.status;
  if (!CONSENT_STATUSES.has(status)) throw new HttpError(400, "invalid_request");
  if (status === "opted_in") {
    const email = cleanEmail(ctx.body.email);
    const installId = typeof ctx.body.installId === "string" ? ctx.body.installId.trim() : "";
    const textVersion = ctx.body.textVersion;
    if (!email || !CONSENT_INSTALL_ID.test(installId) || typeof textVersion !== "string" || !CONSENT_VERSION.test(textVersion)) {
      throw new HttpError(400, "invalid_request");
    }
    const secret = ctx.store.serviceSecret("updates-consent-receipts");
    const receipt = Buffer.from(hmacHex(secret, "updates-consent-v1", email), "hex").toString("base64url");
    ctx.store.setEmailConsent({ email, status, textVersion, installId, receiptHash: sha256Hex(receipt) });
    return json(ctx.res, 200, { receipt });
  }
  const receipt = ctx.body.receipt;
  if (typeof receipt !== "string" || !CONSENT_RECEIPT.test(receipt)) throw new HttpError(400, "invalid_request");
  const consent = ctx.store.emailConsentByReceiptHash(sha256Hex(receipt));
  if (!consent) throw new HttpError(404, "unknown_receipt");
  ctx.store.setEmailConsent({
    email: consent.email,
    status,
    textVersion: consent.text_version,
    installId: consent.install_id,
    receiptHash: consent.receipt_hash,
  });
  json(ctx.res, 200, { ok: true });
});

const CLOUD_COLORS = new Set(["blue", "green", "amber", "rose", "violet", "slate"]);

/** The @devs report contract the desktop and Cloud homes send: 10,000 description characters, 40 for appVersion and
 * platform, 262,144 for diagnostics, a 600 KB body. */
const REPORT_LIMITS = { description: 10_000, field: 40, diagnostics: 262_144, installId: /^[A-Za-z0-9._:-]{1,128}$/, ids: 50 };
const REPORT_SOURCES = new Set(["bot", "web"]);

function clipReport(value, max) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function reportId() {
  return `br_${randomBytesB64u(16)}`;
}

route("POST", "/api/bug-reports", async (ctx) => {
  rateLimit(ctx, ctx.limits.bugIp, `bug:${ctx.ip}`);
  const installId = typeof ctx.body.installId === "string" ? ctx.body.installId.trim() : "";
  const source = REPORT_SOURCES.has(ctx.body.source) ? ctx.body.source : "web";
  const description = clipReport(ctx.body.description, REPORT_LIMITS.description).trim();
  if (!REPORT_LIMITS.installId.test(installId) || description.length < 1) throw new HttpError(400, "invalid_request");
  const contactEmail = cleanEmail(ctx.body.contactEmail ?? ctx.body.contact) ?? null;
  const report = {
    id: reportId(),
    installId,
    source,
    description,
    appVersion: clipReport(ctx.body.appVersion, REPORT_LIMITS.field).trim() || null,
    platform: clipReport(ctx.body.platform, REPORT_LIMITS.field).trim() || null,
    diagnostics: clipReport(ctx.body.diagnostics, REPORT_LIMITS.diagnostics) || null,
    contactEmail,
  };
  ctx.store.insertBugReport(report);
  ctx.log(`bug report ${report.id} from ${installId} (${source}, ${report.platform ?? "unknown"})`);
  json(ctx.res, 201, { id: report.id });
});

route("POST", "/api/bug-reports/status", async (ctx) => {
  rateLimit(ctx, ctx.limits.bugIp, `bug:${ctx.ip}`);
  const installId = typeof ctx.body.installId === "string" ? ctx.body.installId.trim() : "";
  if (!REPORT_LIMITS.installId.test(installId)) throw new HttpError(400, "invalid_request");
  const ids = Array.isArray(ctx.body.ids)
    ? ctx.body.ids.filter((id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id)).slice(0, REPORT_LIMITS.ids)
    : [];
  const reports = ctx.store.bugReportStatuses(installId, ids).map((row) => ({
    id: row.id,
    status: row.status === "fixed" ? "fixed" : row.status === "unknown" ? "unknown" : "received",
    fixedIn: row.fixed_in ?? null,
  }));
  json(ctx.res, 200, { reports, notify: true });
});

/** The admin reading the reports: a signed-in desktop session whose account is listed in LUNABOT_CLOUD_ADMIN_EMAILS. */
function adminSession(ctx) {
  const session = sessions(ctx);
  if (!ctx.config.adminEmails.includes(String(session.account_email ?? "").toLowerCase())) throw new HttpError(403, "forbidden");
  return session;
}

route("GET", "/api/cloud/desktop/admin/bug-reports", async (ctx) => {
  adminSession(ctx);
  const reports = ctx.store.recentBugReports(100).map((row) => ({
    id: row.id,
    installId: row.install_id,
    source: row.source,
    status: row.status,
    fixedIn: row.fixed_in,
    appVersion: row.app_version,
    platform: row.platform,
    contactEmail: row.contact_email,
    description: row.description,
    diagnostics: row.diagnostics,
    createdAt: Number(row.created_at),
  }));
  json(ctx.res, 200, { reports });
});

route("POST", /^\/api\/cloud\/desktop\/admin\/bug-reports\/[A-Za-z0-9_-]{1,64}\/fixed$/, async (ctx) => {
  adminSession(ctx);
  const id = ctx.path.split("/").at(-2);
  const fixedIn = cleanVersion(ctx.body.fixedIn);
  if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(fixedIn)) throw new HttpError(400, "invalid_request");
  const report = ctx.store.markBugReportFixed(id, fixedIn);
  if (!report) throw new HttpError(404, "not_found");
  json(ctx.res, 200, { id: report.id, status: report.status, fixedIn: report.fixed_in });
});

function cleanCloudName(value) {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim();
  return name && [...name].length <= 40 && !/[\p{Cc}<>]/u.test(name) ? name : null;
}

route("POST", "/api/cloud/desktop/clouds", async (ctx) => {
  const session = sessions(ctx);
  if (session.plan_status !== "active" || Number(session.plan_expires_at) <= Date.now()) {
    throw new HttpError(403, "signup_closed", { addBlocked: "signups_closed" });
  }
  const tier = ctx.body.tier;
  const name = cleanCloudName(ctx.body.name);
  const color = ctx.body.color === null || ctx.body.color === undefined ? null : ctx.body.color;
  if (!validPlan(tier) || !name || (color !== null && !CLOUD_COLORS.has(color))) throw new HttpError(400, "invalid_request");
  rateLimit(ctx, ctx.limits.checkoutIp, `checkout:${ctx.ip}`);
  let cloud;
  try {
    cloud = await ctx.provisioner.create({ accountId: session.account_id, tier, name, color });
  } catch (error) {
    if (error?.code === "cloud_cap") throw new HttpError(409, "cap", { addBlocked: "cap" });
    throw error;
  }
  json(ctx.res, 200, {
    cloudContractVersion: 1,
    cloudId: cloud.id,
    checkoutUrl: `${ctx.config.origin}/provision?cloud=${encodeURIComponent(cloud.id)}`,
  });
});

route("POST", "/api/cloud/desktop/organizations", async (ctx) => {
  sessions(ctx);
  throw new HttpError(403, "blocked", { blocked: "off" });
});

route("PATCH", /^\/api\/cloud\/desktop\/clouds\/[A-Za-z0-9_-]{1,64}$/, async (ctx) => {
  const session = sessions(ctx);
  const id = ctx.path.split("/").at(-1);
  if (!isCloudId(id)) throw new HttpError(400, "invalid_request");
  const cloud = ownCloud(ctx, session, id);
  if (!cloud) throw new HttpError(404, "not_found");
  const color = ctx.body.color;
  if (!(color === null || CLOUD_COLORS.has(color))) throw new HttpError(400, "invalid_request");
  ctx.store.updateCloud(id, { color });
  json(ctx.res, 200, {});
});

route("POST", /^\/api\/cloud\/desktop\/clouds\/[A-Za-z0-9_-]{1,64}\/hide$/, async (ctx) => {
  const session = sessions(ctx);
  const id = ctx.path.split("/").at(-1);
  if (!isCloudId(id)) throw new HttpError(400, "invalid_request");
  const cloud = ownCloud(ctx, session, id);
  if (!cloud) throw new HttpError(404, "not_found");
  ctx.store.hideCloud(id);
  json(ctx.res, 200, {});
});

function renewalPayload(cloud, subscription) {
  const renewsAt = Number(subscription.next_billing_at) > 0 ? Number(subscription.next_billing_at) : null;
  const cancelled = Number(subscription.cancel_at_period_end) === 1;
  return {
    cloudContractVersion: 1,
    cloud: {
      id: cloud.id,
      primary: true,
      cancelAtPeriodEnd: cancelled,
      ...(cancelled || !renewsAt ? {} : { renewsAt }),
      renewal: { trial: subscription.status === "trialing", endsAt: renewsAt, keptDays: null },
    },
  };
}

async function setRenewal(ctx, cancel) {
  const session = sessions(ctx);
  const id = ctx.path.split("/").at(-2);
  if (!isCloudId(id)) throw new HttpError(400, "invalid_request");
  const cloud = ownCloud(ctx, session, id);
  if (!cloud) throw new HttpError(404, "not_found");
  requirePayments(ctx);
  const subscription = paymentSubscription(ctx, session);
  if (Number(subscription.cancel_at_period_end) === (cancel ? 1 : 0)) return json(ctx.res, 200, renewalPayload(cloud, subscription));
  let updated;
  try {
    updated = await ctx.payments.updateSubscription(subscription.subscription_id, { cancel_at_next_billing_date: cancel });
  } catch (error) {
    throw paymentFailure(error);
  }
  const nextBillingAt = isoMs(updated?.next_billing_date) ?? (Number(subscription.next_billing_at) || null);
  ctx.store.upsertPaymentSubscription({
    accountId: session.account_id,
    customerId: updated?.customer?.customer_id ?? subscription.customer_id,
    subscriptionId: subscription.subscription_id,
    productId: updated?.product_id ?? subscription.product_id,
    status: updated?.status ?? subscription.status,
    cancelAtPeriodEnd: cancel,
    nextBillingAt,
  });
  if (nextBillingAt && ["active", "trialing"].includes(String(updated?.status ?? subscription.status))) {
    const tier = tierForProduct(ctx.config, updated?.product_id ?? subscription.product_id) ?? session.plan_tier;
    ctx.store.updatePlan(session.account_id, { tier, status: "active", expiresAt: nextBillingAt });
  }
  json(ctx.res, 200, renewalPayload(cloud, ctx.store.paymentSubscription(session.account_id)));
}

route("POST", /^\/api\/cloud\/desktop\/clouds\/[A-Za-z0-9_-]{1,64}\/cancel$/, async (ctx) => setRenewal(ctx, true));

route("POST", /^\/api\/cloud\/desktop\/clouds\/[A-Za-z0-9_-]{1,64}\/keep$/, async (ctx) => setRenewal(ctx, false));

route("POST", "/api/cloud/checkout/create", async (ctx) => {
  const plan = ctx.body.plan;
  if (!validPlan(plan)) throw new HttpError(400, "invalid_request");
  requirePayments(ctx);
  rateLimit(ctx, ctx.limits.checkoutIp, `checkout:${ctx.ip}`);
  const checkout = ctx.store.insertCheckout({
    id: `co_${randomBytesB64u(16)}`,
    plan,
    source: "web",
    expiresAt: Date.now() + CHECKOUT_TTL_MS,
  });
  json(ctx.res, 200, { url: `${ctx.config.origin}/pro/buy?checkout=${encodeURIComponent(checkout.id)}` });
});

route("POST", "/api/cloud/checkout/start", async (ctx) => {
  const checkout = ctx.store.checkout(String(ctx.body.checkoutId ?? ""));
  if (!checkout || checkout.status !== "open" || Number(checkout.expires_at) <= Date.now()) throw new HttpError(410, "expired");
  const attempt = await sendOtp(ctx, { email: ctx.body.email, purpose: "checkout", checkoutId: checkout.id });
  json(ctx.res, 200, { attempt });
});

route("POST", "/api/cloud/checkout/verify", async (ctx) => {
  const { account, row } = await verifyOtp(ctx, { attempt: ctx.body.attempt, code: ctx.body.code, purpose: "checkout" });
  const checkout = ctx.store.checkout(String(row.checkout_id ?? ""));
  if (!checkout || checkout.status !== "open" || Number(checkout.expires_at) <= Date.now()) throw new HttpError(410, "expired");
  const existingSubscription = ctx.store.paymentSubscription(account.id);
  if (account.plan_status === "active" || ["active", "trialing"].includes(String(existingSubscription?.status ?? ""))) throw new HttpError(409, "already_subscribed");
  const url = await attachDodoCheckout(ctx, checkout, account.id, account.email);
  json(ctx.res, 200, { ok: true, url });
});

route("POST", "/api/cloud/webhooks/dodo", async (ctx) => {
  if (!ctx.config.dodo?.webhookKey) throw new HttpError(503, "temporarily_unavailable");
  const webhookId = String(ctx.req.headers["webhook-id"] ?? ctx.req.headers["svix-id"] ?? "");
  if (!webhookId || !verifyDodoWebhook(ctx.rawBody, ctx.req.headers, ctx.config.dodo.webhookKey)) throw new HttpError(401, "invalid_signature");
  if (ctx.store.paymentEvent(webhookId)) return json(ctx.res, 200, { ok: true, duplicate: true });

  const data = ctx.body?.data;
  if (!data || data.payload_type !== "Subscription" || typeof data.subscription_id !== "string") {
    ctx.store.recordPaymentEvent(webhookId, String(ctx.body.type ?? ""));
    return json(ctx.res, 200, { ok: true, ignored: true });
  }
  const metadata = data.metadata && typeof data.metadata === "object" ? data.metadata : {};
  const accountId = typeof metadata.lunabot_account_id === "string" ? metadata.lunabot_account_id : null;
  const email = typeof data.customer?.email === "string" ? data.customer.email : null;
  const account = (accountId ? ctx.store.accountById(accountId) : null) ?? (email ? ctx.store.accountByEmail(email) : null);
  if (!account) {
    ctx.store.recordPaymentEvent(webhookId, String(ctx.body.type ?? ""));
    return json(ctx.res, 200, { ok: true, unmatched: true });
  }

  const localSubscription = ctx.store.paymentSubscription(account.id);
  if (localSubscription && localSubscription.subscription_id !== data.subscription_id && subscriptionInUse(localSubscription)) {
    ctx.store.recordPaymentEvent(webhookId, String(ctx.body.type ?? ""));
    return json(ctx.res, 200, { ok: true, ignored: true, reason: "duplicate_subscription" });
  }

  const eventAt = isoMs(ctx.body.timestamp);
  const existingSubscription = ctx.store.paymentSubscriptionBySubscriptionId(data.subscription_id);
  if (eventAt && Number(existingSubscription?.last_event_at) > eventAt) {
    ctx.store.recordPaymentEvent(webhookId, String(ctx.body.type ?? ""));
    return json(ctx.res, 200, { ok: true, stale: true });
  }

  const nextBillingAt = isoMs(data.next_billing_date);
  ctx.store.upsertPaymentSubscription({
    accountId: account.id,
    customerId: data.customer?.customer_id ?? "",
    subscriptionId: data.subscription_id,
    productId: String(data.product_id ?? ""),
    status: String(data.status ?? ""),
    cancelAtPeriodEnd: data.cancel_at_next_billing_date === true,
    nextBillingAt,
    eventAt,
  });

  const tier = tierForProduct(ctx.config, String(data.product_id ?? ""));
  if (tier) {
    const active = ["active", "trialing"].includes(String(data.status));
    const scheduledCancelActive = data.status === "cancelled" && data.cancel_at_next_billing_date === true && nextBillingAt && nextBillingAt > Date.now();
    if (active || scheduledCancelActive) {
      ctx.store.updatePlan(account.id, { tier, status: "active", expiresAt: nextBillingAt ?? Date.now() + 30 * DAY_MS });
    } else if (data.status === "past_due") {
      const graceEndsAt = isoMs(data.past_due_ends_at);
      if (graceEndsAt && graceEndsAt > Date.now()) {
        ctx.store.updatePlan(account.id, { tier, status: "active", expiresAt: graceEndsAt });
      } else {
        ctx.store.updatePlan(account.id, { tier, status: "past_due", expiresAt: Date.now() });
      }
    } else if (["cancelled", "expired", "failed", "on_hold", "paused"].includes(String(data.status))) {
      ctx.store.updatePlan(account.id, { tier, status: String(data.status), expiresAt: Date.now() });
    }
  }

  const checkoutId = typeof metadata.lunabot_checkout_id === "string" ? metadata.lunabot_checkout_id : null;
  if (checkoutId && ["active", "trialing"].includes(String(data.status))) ctx.store.completeCheckout(checkoutId, account.id);
  ctx.store.recordPaymentEvent(webhookId, String(ctx.body.type ?? ""));
  json(ctx.res, 200, { ok: true });
});

export function adminPlans() {
  return PLANS;
}
