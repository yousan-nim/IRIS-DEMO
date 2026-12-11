import { createHmac, timingSafeEqual } from "node:crypto";

const LINE_USER_ID_PATTERN = /^U[0-9a-f]{32}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN_TTL_SECONDS = 60 * 60;
const SIGNING_DOMAIN = "IRIS_QUOTATION_V1\0";

export type QuotationIdentity = {
  orderId: string;
  lineUserId: string;
};

type QuotationTokenPayload = {
  v: 1;
  orderId: string;
  sub: string;
  exp: number;
};

export class QuotationTokenError extends Error {
  constructor() {
    super("Invalid quotation token.");
    this.name = "QuotationTokenError";
  }
}

function assertSecret(secret: string): void {
  if (secret.length < 32) {
    throw new QuotationTokenError();
  }
}

function assertIdentity(identity: QuotationIdentity): void {
  if (
    !UUID_PATTERN.test(identity.orderId) ||
    !LINE_USER_ID_PATTERN.test(identity.lineUserId)
  ) {
    throw new QuotationTokenError();
  }
}

function signature(payload: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(SIGNING_DOMAIN)
    .update(payload)
    .digest("base64url");
}

function isTokenPayload(value: unknown): value is QuotationTokenPayload {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const payload = value as Record<string, unknown>;
  return (
    Object.keys(payload).length === 4 &&
    payload.v === 1 &&
    typeof payload.orderId === "string" &&
    UUID_PATTERN.test(payload.orderId) &&
    typeof payload.sub === "string" &&
    LINE_USER_ID_PATTERN.test(payload.sub) &&
    Number.isSafeInteger(payload.exp)
  );
}

export function createQuotationToken(
  identity: QuotationIdentity,
  secret: string,
  nowMs: number = Date.now(),
): string {
  assertSecret(secret);
  assertIdentity(identity);
  if (!Number.isFinite(nowMs)) {
    throw new QuotationTokenError();
  }

  const payload = Buffer.from(
    JSON.stringify({
      v: 1,
      orderId: identity.orderId,
      sub: identity.lineUserId,
      exp: Math.floor(nowMs / 1_000) + TOKEN_TTL_SECONDS,
    } satisfies QuotationTokenPayload),
  ).toString("base64url");
  return `${payload}.${signature(payload, secret)}`;
}

export function readQuotationToken(
  token: string,
  expectedOrderId: string,
  secret: string,
  nowMs: number = Date.now(),
): QuotationIdentity {
  assertSecret(secret);
  if (!UUID_PATTERN.test(expectedOrderId) || !Number.isFinite(nowMs)) {
    throw new QuotationTokenError();
  }

  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new QuotationTokenError();
  }
  const expectedSignature = Buffer.from(signature(parts[0], secret));
  const receivedSignature = Buffer.from(parts[1]);
  if (
    expectedSignature.length !== receivedSignature.length ||
    !timingSafeEqual(expectedSignature, receivedSignature)
  ) {
    throw new QuotationTokenError();
  }

  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    throw new QuotationTokenError();
  }
  if (
    !isTokenPayload(value) ||
    value.orderId !== expectedOrderId ||
    value.exp <= Math.floor(nowMs / 1_000)
  ) {
    throw new QuotationTokenError();
  }

  return { orderId: value.orderId, lineUserId: value.sub };
}

export function createQuotationUrl(
  appBaseUrl: string,
  identity: QuotationIdentity,
  secret: string,
  nowMs: number = Date.now(),
): string {
  const url = new URL(
    `/api/v1/quotations/${encodeURIComponent(identity.orderId)}`,
    appBaseUrl,
  );
  url.searchParams.set(
    "token",
    createQuotationToken(identity, secret, nowMs),
  );
  return url.toString();
}
