import assert from "node:assert/strict";
import test from "node:test";
import { LineIdentityError } from "./line-auth.ts";
import {
  handleLineAuthRequest,
  type LineAuthHandlerDependencies,
} from "./auth-handler.ts";

const rawIdToken = "header.payload.signature";
const lineUserId = "U66666666666666666666666666666666";

function request(
  body: unknown,
  origin = "https://iris.yousan-nim.com",
  contentType = "application/json",
) {
  return new Request("https://iris.yousan-nim.com/api/v1/auth/line", {
    method: "POST",
    headers: { origin, "content-type": contentType },
    body: JSON.stringify(body),
  });
}

function dependencies(
  overrides: Partial<LineAuthHandlerDependencies> = {},
): LineAuthHandlerDependencies {
  return {
    allowRequest: () => true,
    verifyIdToken: async () => ({ lineUserId, displayName: "IRIS User" }),
    ensureAccount: async () => "60000000-0000-4000-8000-000000000001",
    createSession: () => "signed-session-token",
    secureCookies: true,
    ...overrides,
  };
}

test("LINE auth rate limits before reading or verifying credentials", async () => {
  let verifyCalls = 0;
  const response = await handleLineAuthRequest(
    request({ idToken: rawIdToken }),
    dependencies({
      allowRequest: () => false,
      verifyIdToken: async () => {
        verifyCalls += 1;
        return { lineUserId, displayName: null };
      },
    }),
  );

  assert.equal(response.status, 429);
  assert.equal(await errorCode(response), "RATE_LIMITED");
  assert.equal(verifyCalls, 0);
});

async function errorCode(response: Response): Promise<string> {
  const body = (await response.json()) as { error: { code: string } };
  return body.error.code;
}

test("LINE auth verifies the raw token, touches the account, and sets a session", async () => {
  let verifiedToken = "";
  let ensuredUser = "";
  let sessionUser = "";

  const response = await handleLineAuthRequest(
    request({ idToken: rawIdToken }),
    dependencies({
      verifyIdToken: async (token) => {
        verifiedToken = token;
        return { lineUserId, displayName: "IRIS User" };
      },
      ensureAccount: async (userId) => {
        ensuredUser = userId;
        return "60000000-0000-4000-8000-000000000001";
      },
      createSession: (userId) => {
        sessionUser = userId;
        return "signed-session-token";
      },
    }),
  );

  assert.equal(response.status, 200);
  const responseText = await response.text();
  assert.deepEqual(JSON.parse(responseText), { data: { authenticated: true } });
  assert.equal(verifiedToken, rawIdToken);
  assert.equal(ensuredUser, lineUserId);
  assert.equal(sessionUser, lineUserId);
  const cookies = response.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  const cookie = cookies.find((value) => /Path=\/api\/v1(?:;|$)/.test(value)) ?? "";
  const legacyCookie = cookies.find((value) => /Path=\/api\/v1\/cart/.test(value)) ?? "";
  assert.match(cookie, /^iris_line_session=signed-session-token;/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Path=\/api\/v1(?:;|$)/);
  assert.match(legacyCookie, /^iris_line_session=;/);
  assert.match(legacyCookie, /Max-Age=0/);
  assert.doesNotMatch(responseText, /header\.payload/);
});

test("LINE auth rejects cross-origin and malformed requests before verification", async () => {
  let verifyCalls = 0;
  const deps = dependencies({
    verifyIdToken: async () => {
      verifyCalls += 1;
      return { lineUserId, displayName: null };
    },
  });

  const crossOrigin = await handleLineAuthRequest(
    request({ idToken: rawIdToken }, "https://attacker.example"),
    deps,
  );
  const unknownField = await handleLineAuthRequest(
    request({ idToken: rawIdToken, lineUserId }),
    deps,
  );
  const wrongContentType = await handleLineAuthRequest(
    request({ idToken: rawIdToken }, undefined, "text/plain"),
    deps,
  );

  assert.equal(crossOrigin.status, 403);
  assert.equal(await errorCode(crossOrigin), "FORBIDDEN");
  assert.equal(unknownField.status, 400);
  assert.equal(await errorCode(unknownField), "INVALID_REQUEST");
  assert.equal(wrongContentType.status, 400);
  assert.equal(verifyCalls, 0);
});

test("LINE auth maps rejected tokens and provider failures without details", async () => {
  const invalid = await handleLineAuthRequest(
    request({ idToken: rawIdToken }),
    dependencies({
      verifyIdToken: async () => {
        throw new LineIdentityError("INVALID_TOKEN");
      },
    }),
  );
  const unavailable = await handleLineAuthRequest(
    request({ idToken: rawIdToken }),
    dependencies({
      verifyIdToken: async () => {
        throw new LineIdentityError("PROVIDER_UNAVAILABLE");
      },
    }),
  );

  assert.equal(invalid.status, 401);
  assert.equal(await errorCode(invalid), "INVALID_LINE_TOKEN");
  assert.equal(unavailable.status, 500);
  assert.equal(await errorCode(unavailable), "LINE_AUTH_FAILED");
});
