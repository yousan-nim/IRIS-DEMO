import assert from "node:assert/strict";
import test from "node:test";
import {
  createLineSession,
  LineSessionError,
  readLineSession,
} from "./session.ts";

const lineUserId = "U66666666666666666666666666666666";
const secret = "test-session-secret-that-is-at-least-32-characters";
const issuedAtMs = Date.parse("2026-12-09T00:00:00.000Z");

test("LINE session round-trips a verified user for one hour", () => {
  const token = createLineSession(lineUserId, secret, issuedAtMs);

  assert.equal(
    readLineSession(token, secret, issuedAtMs + 59 * 60 * 1_000),
    lineUserId,
  );
});

test("LINE session rejects tampering, expiry, and an invalid secret", () => {
  const token = createLineSession(lineUserId, secret, issuedAtMs);
  const tampered = `${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}`;

  assert.throws(() => readLineSession(tampered, secret, issuedAtMs), LineSessionError);
  assert.throws(
    () => readLineSession(token, secret, issuedAtMs + 60 * 60 * 1_000),
    LineSessionError,
  );
  assert.throws(
    () => createLineSession(lineUserId, "too-short", issuedAtMs),
    LineSessionError,
  );
});

test("LINE session rejects malformed users and token shapes", () => {
  assert.throws(
    () => createLineSession("attacker-controlled-id", secret, issuedAtMs),
    LineSessionError,
  );

  for (const token of ["", "one-part", "a.b.c", "not-base64.not-base64"]) {
    assert.throws(() => readLineSession(token, secret, issuedAtMs), LineSessionError);
  }
});
