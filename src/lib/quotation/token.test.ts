import assert from "node:assert/strict";
import test from "node:test";
import {
  createQuotationToken,
  QuotationTokenError,
  readQuotationToken,
} from "./token.ts";

const secret = "test-session-secret-that-is-at-least-32-characters";
const lineUserId = "U66666666666666666666666666666666";
const orderId = "50000000-0000-4000-8000-000000000001";
const issuedAtMs = Date.parse("2026-12-11T12:00:00.000Z");

test("quotation token round-trips an order-scoped LINE identity for one hour", () => {
  const token = createQuotationToken(
    { orderId, lineUserId },
    secret,
    issuedAtMs,
  );

  assert.deepEqual(
    readQuotationToken(token, orderId, secret, issuedAtMs + 59 * 60 * 1_000),
    { orderId, lineUserId },
  );
});

test("quotation token rejects tampering, expiry, and a different path order", () => {
  const token = createQuotationToken(
    { orderId, lineUserId },
    secret,
    issuedAtMs,
  );
  const tampered = `${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}`;

  assert.throws(
    () => readQuotationToken(tampered, orderId, secret, issuedAtMs),
    QuotationTokenError,
  );
  assert.throws(
    () =>
      readQuotationToken(
        token,
        orderId,
        secret,
        issuedAtMs + 60 * 60 * 1_000,
      ),
    QuotationTokenError,
  );
  assert.throws(
    () =>
      readQuotationToken(
        token,
        "50000000-0000-4000-8000-000000000002",
        secret,
        issuedAtMs,
      ),
    QuotationTokenError,
  );
});

test("quotation token rejects malformed identities and weak secrets", () => {
  assert.throws(
    () =>
      createQuotationToken(
        { orderId: "not-an-order", lineUserId },
        secret,
        issuedAtMs,
      ),
    QuotationTokenError,
  );
  assert.throws(
    () =>
      createQuotationToken(
        { orderId, lineUserId: "attacker-controlled-id" },
        secret,
        issuedAtMs,
      ),
    QuotationTokenError,
  );
  assert.throws(
    () =>
      createQuotationToken(
        { orderId, lineUserId },
        "too-short",
        issuedAtMs,
      ),
    QuotationTokenError,
  );
});
