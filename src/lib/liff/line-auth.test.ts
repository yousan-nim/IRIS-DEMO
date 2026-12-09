import assert from "node:assert/strict";
import test from "node:test";
import {
  LineIdentityError,
  verifyLineIdToken,
  type LineFetch,
} from "./line-auth.ts";

const channelId = "2000000000";
const idToken = "header.payload.signature";

test("verifyLineIdToken sends the raw token to LINE and validates the profile", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const fetcher: LineFetch = async (url, init) => {
    capturedUrl = String(url);
    capturedInit = init;
    return Response.json({
      iss: "https://access.line.me",
      sub: "U66666666666666666666666666666666",
      aud: channelId,
      exp: 1_796_783_600,
      iat: 1_796_780_000,
      name: "IRIS Test User",
    });
  };

  const identity = await verifyLineIdToken(idToken, channelId, fetcher, {
    nowSeconds: 1_796_780_100,
  });

  assert.equal(capturedUrl, "https://api.line.me/oauth2/v2.1/verify");
  assert.equal(capturedInit?.method, "POST");
  assert.equal(
    new Headers(capturedInit?.headers).get("content-type"),
    "application/x-www-form-urlencoded",
  );
  assert.equal(String(capturedInit?.body), `id_token=${idToken}&client_id=${channelId}`);
  assert.deepEqual(identity, {
    lineUserId: "U66666666666666666666666666666666",
    displayName: "IRIS Test User",
  });
});

test("verifyLineIdToken distinguishes rejected tokens from provider failures", async () => {
  await assert.rejects(
    verifyLineIdToken(
      idToken,
      channelId,
      async () => Response.json({ error: "invalid_request" }, { status: 400 }),
    ),
    (error: unknown) => {
      assert.ok(error instanceof LineIdentityError);
      assert.equal(error.code, "INVALID_TOKEN");
      assert.doesNotMatch(error.message, /invalid_request/);
      return true;
    },
  );

  await assert.rejects(
    verifyLineIdToken(
      idToken,
      channelId,
      async () => Response.json({ error: "rate_limited" }, { status: 429 }),
    ),
    (error: unknown) => {
      assert.ok(error instanceof LineIdentityError);
      assert.equal(error.code, "PROVIDER_UNAVAILABLE");
      return true;
    },
  );

  await assert.rejects(
    verifyLineIdToken(idToken, channelId, async () => {
      throw new Error("private network detail");
    }),
    (error: unknown) => {
      assert.ok(error instanceof LineIdentityError);
      assert.equal(error.code, "PROVIDER_UNAVAILABLE");
      assert.doesNotMatch(error.message, /private network detail/);
      return true;
    },
  );
});

test("verifyLineIdToken rejects malformed or mismatched LINE responses", async () => {
  for (const body of [
    { iss: "https://attacker.example", sub: "U66666666666666666666666666666666", aud: channelId, exp: 1_796_783_600 },
    { iss: "https://access.line.me", sub: "attacker", aud: channelId, exp: 1_796_783_600 },
    { iss: "https://access.line.me", sub: "U66666666666666666666666666666666", aud: "wrong", exp: 1_796_783_600 },
    { iss: "https://access.line.me", sub: "U66666666666666666666666666666666", aud: channelId, exp: 1_796_780_000 },
  ]) {
    await assert.rejects(
      verifyLineIdToken(
        idToken,
        channelId,
        async () => Response.json(body),
        { nowSeconds: 1_796_780_100 },
      ),
      LineIdentityError,
    );
  }
});
