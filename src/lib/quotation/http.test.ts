import assert from "node:assert/strict";
import test from "node:test";
import { handleQuotationDownloadRequest } from "./http.ts";
import { quotationFixture } from "./quotation.fixture.ts";
import { createQuotationToken } from "./token.ts";

const secret = "test-session-secret-that-is-at-least-32-characters";
const lineUserId = "U66666666666666666666666666666666";
const orderId = quotationFixture.orderId;
const issuedAtMs = Date.parse("2026-12-11T12:00:00.000Z");

function request(token: string | null): Request {
  const url = new URL(`https://iris.example/api/v1/quotations/${orderId}`);
  if (token !== null) {
    url.searchParams.set("token", token);
  }
  return new Request(url);
}

test("quotation download returns a private PDF for the signed owner", async () => {
  const token = createQuotationToken(
    { orderId, lineUserId },
    secret,
    issuedAtMs,
  );
  const calls: unknown[] = [];
  const response = await handleQuotationDownloadRequest(
    request(token),
    orderId,
    {
      tokenSecret: secret,
      nowMs: issuedAtMs,
      getQuotation: async (receivedOrderId, receivedLineUserId) => {
        calls.push({ receivedOrderId, receivedLineUserId });
        return quotationFixture;
      },
      renderPdf: async () => new Uint8Array([37, 80, 68, 70, 45]),
    },
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(
    response.headers.get("content-disposition"),
    'attachment; filename="QT-20261211-00000001.pdf"',
  );
  assert.deepEqual(calls, [{ receivedOrderId: orderId, receivedLineUserId: lineUserId }]);
  assert.deepEqual(
    new Uint8Array(await response.arrayBuffer()),
    new Uint8Array([37, 80, 68, 70, 45]),
  );
});

test("quotation download rejects missing, tampered, and path-mismatched tokens", async () => {
  const validToken = createQuotationToken(
    { orderId, lineUserId },
    secret,
    issuedAtMs,
  );
  const tampered = `${validToken.slice(0, -1)}${validToken.endsWith("a") ? "b" : "a"}`;

  for (const [token, expectedStatus, expectedCode, pathOrderId] of [
    [null, 400, "INVALID_REQUEST", orderId],
    [tampered, 401, "UNAUTHORIZED", orderId],
    [validToken, 401, "UNAUTHORIZED", "50000000-0000-4000-8000-000000000002"],
  ] as const) {
    const response = await handleQuotationDownloadRequest(
      request(token),
      pathOrderId,
      {
        tokenSecret: secret,
        nowMs: issuedAtMs,
        getQuotation: async () => {
          throw new Error("must not query");
        },
        renderPdf: async () => {
          throw new Error("must not render");
        },
      },
    );
    const body = (await response.json()) as { error: { code: string } };
    assert.equal(response.status, expectedStatus);
    assert.equal(body.error.code, expectedCode);
  }
});

test("quotation download returns stable not-found and internal errors", async () => {
  const token = createQuotationToken(
    { orderId, lineUserId },
    secret,
    issuedAtMs,
  );
  const notFound = await handleQuotationDownloadRequest(request(token), orderId, {
    tokenSecret: secret,
    nowMs: issuedAtMs,
    getQuotation: async () => null,
    renderPdf: async () => new Uint8Array(),
  });
  assert.equal(notFound.status, 404);
  assert.equal(
    ((await notFound.json()) as { error: { code: string } }).error.code,
    "QUOTATION_NOT_FOUND",
  );

  const failed = await handleQuotationDownloadRequest(request(token), orderId, {
    tokenSecret: secret,
    nowMs: issuedAtMs,
    getQuotation: async () => {
      throw new Error("private database detail");
    },
    renderPdf: async () => new Uint8Array(),
  });
  assert.equal(failed.status, 500);
  assert.equal(
    ((await failed.json()) as { error: { code: string } }).error.code,
    "QUOTATION_FAILED",
  );
});
