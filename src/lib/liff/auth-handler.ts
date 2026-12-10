import { LineIdentityError, type LineIdentity } from "./line-auth.ts";
import { lineSessionCookie } from "./session.ts";

const MAX_AUTH_BODY_BYTES = 8 * 1_024;

export type LineAuthHandlerDependencies = {
  allowRequest: (request: Request) => boolean;
  verifyIdToken: (idToken: string) => Promise<LineIdentity>;
  ensureAccount: (lineUserId: string) => Promise<string>;
  createSession: (lineUserId: string) => string;
  secureCookies: boolean;
};

function apiError(status: number, code: string, message: string): Response {
  return Response.json(
    { error: { code, message } },
    { status, headers: { "cache-control": "no-store" } },
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

async function readIdToken(request: Request): Promise<string | null> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return null;
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_AUTH_BODY_BYTES) {
    return null;
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return null;
  }
  if (new TextEncoder().encode(text).byteLength > MAX_AUTH_BODY_BYTES) {
    return null;
  }

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }

  if (
    !isRecord(value) ||
    Object.keys(value).length !== 1 ||
    typeof value.idToken !== "string" ||
    value.idToken.length < 16 ||
    value.idToken.length > MAX_AUTH_BODY_BYTES
  ) {
    return null;
  }
  return value.idToken;
}

function sessionCookie(token: string, secure: boolean): string {
  const parts = [
    `${lineSessionCookie.name}=${encodeURIComponent(token)}`,
    `Max-Age=${lineSessionCookie.maxAge}`,
    `Path=${lineSessionCookie.path}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

function expiredLegacyCartCookie(secure: boolean): string {
  const parts = [
    `${lineSessionCookie.name}=`,
    "Max-Age=0",
    "Path=/api/v1/cart",
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export async function handleLineAuthRequest(
  request: Request,
  dependencies: LineAuthHandlerDependencies,
): Promise<Response> {
  if (!isSameOrigin(request)) {
    return apiError(403, "FORBIDDEN", "ไม่อนุญาตให้เข้าสู่ระบบจากเว็บไซต์นี้");
  }

  if (!dependencies.allowRequest(request)) {
    return apiError(429, "RATE_LIMITED", "ลองเข้าสู่ระบบใหม่อีกครั้งในอีกสักครู่");
  }

  const idToken = await readIdToken(request);
  if (!idToken) {
    return apiError(400, "INVALID_REQUEST", "ข้อมูลเข้าสู่ระบบไม่ถูกต้อง");
  }

  let identity: LineIdentity;
  try {
    identity = await dependencies.verifyIdToken(idToken);
  } catch (error) {
    if (error instanceof LineIdentityError && error.code === "INVALID_TOKEN") {
      return apiError(401, "INVALID_LINE_TOKEN", "กรุณาเข้าสู่ระบบผ่าน LINE อีกครั้ง");
    }
    return apiError(500, "LINE_AUTH_FAILED", "ไม่สามารถเข้าสู่ระบบผ่าน LINE ได้");
  }

  let token: string;
  try {
    await dependencies.ensureAccount(identity.lineUserId);
    token = dependencies.createSession(identity.lineUserId);
  } catch {
    return apiError(500, "LINE_AUTH_FAILED", "ไม่สามารถเข้าสู่ระบบผ่าน LINE ได้");
  }

  const headers = new Headers({ "cache-control": "no-store" });
  headers.append(
    "set-cookie",
    sessionCookie(token, dependencies.secureCookies),
  );
  headers.append(
    "set-cookie",
    expiredLegacyCartCookie(dependencies.secureCookies),
  );

  return Response.json(
    { data: { authenticated: true } },
    {
      status: 200,
      headers,
    },
  );
}
