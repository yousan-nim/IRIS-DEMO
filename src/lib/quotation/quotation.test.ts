import assert from "node:assert/strict";
import test from "node:test";
import {
  getLineOrderQuotation,
  QuotationDataError,
} from "./quotation.ts";
import { quotationFixture } from "./quotation.fixture.ts";

const orderId = "50000000-0000-4000-8000-000000000001";
const lineUserId = "U66666666666666666666666666666666";

test("quotation adapter returns only the owner-scoped order snapshot", async () => {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const result = await getLineOrderQuotation(
    async (name, args) => {
      calls.push({ name, args });
      return { data: quotationFixture, error: null };
    },
    orderId,
    lineUserId,
  );

  assert.deepEqual(calls, [
    {
      name: "get_line_order_quotation",
      args: { p_order_id: orderId, p_line_user_id: lineUserId },
    },
  ]);
  assert.deepEqual(result, quotationFixture);
});

test("quotation adapter returns null when no owned order exists", async () => {
  assert.equal(
    await getLineOrderQuotation(
      async () => ({ data: null, error: null }),
      orderId,
      lineUserId,
    ),
    null,
  );
});

test("quotation adapter rejects malformed database data and provider errors", async () => {
  await assert.rejects(
    getLineOrderQuotation(
      async () => ({
        data: { ...quotationFixture, grandTotalThb: "780" },
        error: null,
      }),
      orderId,
      lineUserId,
    ),
    QuotationDataError,
  );
  await assert.rejects(
    getLineOrderQuotation(
      async () => ({
        data: { ...quotationFixture, grandTotalThb: 781 },
        error: null,
      }),
      orderId,
      lineUserId,
    ),
    QuotationDataError,
  );
  await assert.rejects(
    getLineOrderQuotation(
      async () => ({ data: null, error: new Error("private detail") }),
      orderId,
      lineUserId,
    ),
    QuotationDataError,
  );
});
