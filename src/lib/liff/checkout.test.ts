import assert from "node:assert/strict";
import test from "node:test";
import type { RpcInvoker } from "../product-qa/search-products.ts";
import {
  createLineOrderFromCart,
  LiffCheckoutError,
  type LiffCheckoutInput,
} from "./checkout.ts";

const lineUserId = "U77777777777777777777777777777777";
const checkout: LiffCheckoutInput = {
  requestId: "70000000-0000-4000-8000-000000000001",
  recipientName: "สมชาย ใจดี",
  phone: "0812345678",
  addressLine1: "99 ถนนสุขุมวิท",
  addressLine2: "อาคาร A ชั้น 2",
  subdistrict: "คลองเตย",
  district: "คลองเตย",
  province: "กรุงเทพมหานคร",
  postalCode: "10110",
  notes: "โทรก่อนจัดส่ง",
};

test("createLineOrderFromCart sends only verified ownership and address data", async () => {
  let capturedName = "";
  let capturedArgs: Record<string, unknown> = {};
  const rpc: RpcInvoker = async (name, args) => {
    capturedName = name;
    capturedArgs = args;
    return {
      data: [
        {
          outcome: "CREATED",
          order_id: "20000000-0000-4000-8000-000000000001",
          order_number: "ORD-20261210-00000001",
          order_total_thb: 360,
          order_placed_at: "2026-12-10T12:00:00+00:00",
        },
      ],
      error: null,
    };
  };

  const result = await createLineOrderFromCart(rpc, lineUserId, checkout);

  assert.equal(capturedName, "create_line_order_from_cart");
  assert.deepEqual(capturedArgs, {
    p_line_user_id: lineUserId,
    p_request_id: checkout.requestId,
    p_recipient_name: checkout.recipientName,
    p_phone: checkout.phone,
    p_address_line1: checkout.addressLine1,
    p_address_line2: checkout.addressLine2,
    p_subdistrict: checkout.subdistrict,
    p_district: checkout.district,
    p_province: checkout.province,
    p_postal_code: checkout.postalCode,
    p_notes: checkout.notes,
  });
  assert.deepEqual(result, {
    outcome: "CREATED",
    order: {
      orderId: "20000000-0000-4000-8000-000000000001",
      orderNumber: "ORD-20261210-00000001",
      status: "confirmed",
      paymentMethod: "cod",
      totalThb: 360,
      placedAt: "2026-12-10T12:00:00.000Z",
    },
  });
});

test("createLineOrderFromCart maps stable checkout conflicts", async () => {
  for (const outcome of [
    "EMPTY_CART",
    "PRODUCT_UNAVAILABLE",
    "INSUFFICIENT_STOCK",
  ] as const) {
    const rpc: RpcInvoker = async () => ({
      data: [
        {
          outcome,
          order_id: null,
          order_number: null,
          order_total_thb: null,
          order_placed_at: null,
        },
      ],
      error: null,
    });

    assert.deepEqual(
      await createLineOrderFromCart(rpc, lineUserId, checkout),
      { outcome },
    );
  }
});

test("createLineOrderFromCart rejects invalid input and malformed provider data", async () => {
  const shouldNotRun: RpcInvoker = async () => {
    throw new Error("RPC should not run");
  };
  await assert.rejects(
    createLineOrderFromCart(shouldNotRun, "attacker", checkout),
    LiffCheckoutError,
  );
  await assert.rejects(
    createLineOrderFromCart(shouldNotRun, lineUserId, {
      ...checkout,
      postalCode: "not-postal",
    }),
    LiffCheckoutError,
  );

  for (const result of [
    { data: [], error: null },
    { data: [{ outcome: "CREATED" }], error: null },
    { data: [{ outcome: "UNKNOWN" }], error: null },
    { data: null, error: { message: "private database detail" } },
  ]) {
    await assert.rejects(
      createLineOrderFromCart(async () => result, lineUserId, checkout),
      (error: unknown) => {
        assert.ok(error instanceof LiffCheckoutError);
        assert.doesNotMatch(error.message, /private database detail/);
        return true;
      },
    );
  }
});
