import { createHmac, timingSafeEqual } from "node:crypto";

export class PaymentError extends Error {
  constructor(message, { status = 502, code = "provider_error", details = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const trimSlash = (value) => String(value ?? "").replace(/\/+$/, "");
const PRORATION_MODE = "prorated_immediately_keep_cycle";

export function createPaymentClient(config, fetcher = fetch) {
  const dodo = config.dodo ?? {};
  if (!dodo.apiKey) return null;
  const baseUrl = trimSlash(dodo.baseUrl || "https://test.dodopayments.com");

  async function request(method, path, body = undefined, idempotencyKey = null) {
    let response;
    try {
      response = await fetcher(`${baseUrl}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${dodo.apiKey}`,
          "content-type": "application/json",
          ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      throw new PaymentError(error?.message ?? "payment provider unavailable", { status: 502, code: "provider_error" });
    }
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!response.ok) {
      const code = typeof data?.code === "string" ? data.code.toLowerCase() : "provider_error";
      throw new PaymentError(typeof data?.message === "string" ? data.message : `Dodo answered ${response.status}`, {
        status: response.status,
        code,
        details: data,
      });
    }
    return data;
  }

  return {
    createCheckout(input, idempotencyKey = null) {
      return request("POST", "/checkouts", input, idempotencyKey);
    },
    previewPlanChange(subscriptionId, productId) {
      return request("POST", `/subscriptions/${encodeURIComponent(subscriptionId)}/change-plan/preview`, {
        product_id: productId,
        quantity: 1,
        proration_billing_mode: PRORATION_MODE,
      });
    },
    changePlan(subscriptionId, productId, idempotencyKey = null) {
      return request("POST", `/subscriptions/${encodeURIComponent(subscriptionId)}/change-plan`, {
        product_id: productId,
        quantity: 1,
        proration_billing_mode: PRORATION_MODE,
        effective_at: "immediately",
        on_payment_failure: "prevent_change",
      }, idempotencyKey);
    },
    getSubscription(subscriptionId) {
      return request("GET", `/subscriptions/${encodeURIComponent(subscriptionId)}`);
    },
    updateSubscription(subscriptionId, input) {
      return request("PATCH", `/subscriptions/${encodeURIComponent(subscriptionId)}`, input);
    },
  };
}

const headerValue = (headers, name) => {
  const value = headers?.[name] ?? headers?.[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : typeof value === "string" ? value : "";
};

function webhookSecretBytes(secret) {
  const text = String(secret ?? "").trim().replace(/^whsec_/, "");
  if (!text) return null;
  try {
    const bytes = Buffer.from(text, "base64");
    return bytes.length ? bytes : null;
  } catch {
    return null;
  }
}

export function verifyDodoWebhook(rawBody, headers, secret, nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = 300) {
  const id = headerValue(headers, "webhook-id") || headerValue(headers, "svix-id");
  const timestampText = headerValue(headers, "webhook-timestamp") || headerValue(headers, "svix-timestamp");
  const signatureHeader = headerValue(headers, "webhook-signature") || headerValue(headers, "svix-signature");
  const timestamp = Number(timestampText);
  const key = webhookSecretBytes(secret);
  if (!id || !Number.isSafeInteger(timestamp) || Math.abs(nowSeconds - timestamp) > toleranceSeconds || !signatureHeader || !key) return false;
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : String(rawBody)}`).digest("base64");
  const expectedBytes = Buffer.from(expected);
  return signatureHeader.split(/\s+/).some((part) => {
    const [version, signature] = part.split(",", 2);
    if (version !== "v1" || !signature) return false;
    const given = Buffer.from(signature);
    return given.length === expectedBytes.length && timingSafeEqual(given, expectedBytes);
  });
}

export function isoMs(value) {
  const ms = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isSafeInteger(ms) && ms > 0 ? ms : null;
}
