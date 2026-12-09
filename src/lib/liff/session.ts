import { createHmac, timingSafeEqual } from "node:crypto";

const LINE_USER_ID_PATTERN = /^U[0-9a-f]{32}$/;
const SESSION_TTL_SECONDS = 60 * 60;

type SessionPayload = {
  v: 1;
  sub: string;
  exp: number;
};

export class LineSessionError extends Error {
  constructor() {
    super("Invalid LINE session.");
    this.name = "LineSessionError";
  }
}

function assertSecret(secret: string): void {
  if (secret.length < 32) {
    throw new LineSessionError();
  }
}

function signature(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function isSessionPayload(value: unknown): value is SessionPayload {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const payload = value as Record<string, unknown>;
  return (
    Object.keys(payload).length === 3 &&
    payload.v === 1 &&
    typeof payload.sub === "string" &&
    LINE_USER_ID_PATTERN.test(payload.sub) &&
    Number.isSafeInteger(payload.exp)
  );
}

export function createLineSession(
  lineUserId: string,
  secret: string,
  nowMs: number = Date.now(),
): string {
  assertSecret(secret);
  if (!LINE_USER_ID_PATTERN.test(lineUserId) || !Number.isFinite(nowMs)) {
    throw new LineSessionError();
  }

  const payload = Buffer.from(
    JSON.stringify({
      v: 1,
      sub: lineUserId,
      exp: Math.floor(nowMs / 1_000) + SESSION_TTL_SECONDS,
    } satisfies SessionPayload),
  ).toString("base64url");

  return `${payload}.${signature(payload, secret)}`;
}

export function readLineSession(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): string {
  assertSecret(secret);
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1] || !Number.isFinite(nowMs)) {
    throw new LineSessionError();
  }

  const expected = Buffer.from(signature(parts[0], secret));
  const received = Buffer.from(parts[1]);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    throw new LineSessionError();
  }

  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    throw new LineSessionError();
  }

  if (!isSessionPayload(value) || value.exp <= Math.floor(nowMs / 1_000)) {
    throw new LineSessionError();
  }

  return value.sub;
}

export const lineSessionCookie = {
  name: "iris_line_session",
  maxAge: SESSION_TTL_SECONDS,
  path: "/api/v1/cart",
} as const;
