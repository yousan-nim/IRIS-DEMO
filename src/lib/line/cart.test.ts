import assert from "node:assert/strict";
import test from "node:test";
import {
  addLineCartItem,
  LineCartError,
  parseAddToCartCommand,
} from "./cart.ts";

test("parseAddToCartCommand accepts only the exact LINE card command", () => {
  assert.deepEqual(
    parseAddToCartCommand("ใส่ตะกร้า IRIS-WATER-001"),
    { sku: "IRIS-WATER-001", quantityCartons: 1 },
  );
  assert.deepEqual(
    parseAddToCartCommand("  ใส่ตะกร้า iris-tea-001  "),
    { sku: "IRIS-TEA-001", quantityCartons: 1 },
  );

  for (const value of [
    "ใส่ตะกร้า",
    "ใส่ตะกร้า  IRIS-WATER-001",
    "ช่วยใส่ตะกร้า IRIS-WATER-001",
    "ใส่ตะกร้า OTHER-WATER-001",
    "ใส่ตะกร้า IRIS-WATER-001 จำนวน 2",
    `ใส่ตะกร้า IRIS-${"A".repeat(60)}`,
  ]) {
    assert.equal(parseAddToCartCommand(value), null, value);
  }
});

test("addLineCartItem calls the server RPC and validates an added result", async () => {
  let rpcName = "";
  let rpcArguments: Record<string, unknown> = {};

  const result = await addLineCartItem(
    async (name, args) => {
      rpcName = name;
      rpcArguments = args;
      return {
        data: [
          {
            outcome: "ADDED",
            cart_id: "40000000-0000-4000-8000-000000000001",
            sku: "IRIS-WATER-001",
            product_name: "น้ำแร่ธรรมชาติ",
            item_quantity_cartons: 2,
            cart_quantity_cartons: 3,
            cart_total_thb: 600,
          },
        ],
        error: null,
      };
    },
    {
      webhookEventId: "01LINEPRODUCTQATEST00000001",
      lineUserId: "U22222222222222222222222222222222",
      sku: "IRIS-WATER-001",
      quantityCartons: 1,
    },
  );

  assert.equal(rpcName, "add_line_cart_item_once");
  assert.deepEqual(rpcArguments, {
    p_webhook_event_id: "01LINEPRODUCTQATEST00000001",
    p_line_user_id: "U22222222222222222222222222222222",
    p_sku: "IRIS-WATER-001",
    p_quantity_cartons: 1,
  });
  assert.deepEqual(result, {
    outcome: "ADDED",
    cartId: "40000000-0000-4000-8000-000000000001",
    sku: "IRIS-WATER-001",
    productName: "น้ำแร่ธรรมชาติ",
    itemQuantityCartons: 2,
    cartQuantityCartons: 3,
    cartTotalThb: 600,
  });
});

test("addLineCartItem maps unavailable and insufficient-stock outcomes", async () => {
  const unavailable = await addLineCartItem(
    async () => ({
      data: [
        {
          outcome: "PRODUCT_UNAVAILABLE",
          cart_id: null,
          sku: "IRIS-OFF-001",
          product_name: null,
          item_quantity_cartons: null,
          cart_quantity_cartons: null,
          cart_total_thb: null,
        },
      ],
      error: null,
    }),
    {
      webhookEventId: "01LINEPRODUCTQATEST00000001",
      lineUserId: "U22222222222222222222222222222222",
      sku: "IRIS-OFF-001",
      quantityCartons: 1,
    },
  );

  const insufficient = await addLineCartItem(
    async () => ({
      data: [
        {
          outcome: "INSUFFICIENT_STOCK",
          cart_id: null,
          sku: "IRIS-JUICE-001",
          product_name: "น้ำส้ม",
          item_quantity_cartons: null,
          cart_quantity_cartons: null,
          cart_total_thb: null,
        },
      ],
      error: null,
    }),
    {
      webhookEventId: "01LINEPRODUCTQATEST00000002",
      lineUserId: "U22222222222222222222222222222222",
      sku: "IRIS-JUICE-001",
      quantityCartons: 1,
    },
  );

  assert.deepEqual(unavailable, {
    outcome: "PRODUCT_UNAVAILABLE",
    sku: "IRIS-OFF-001",
  });
  assert.deepEqual(insufficient, {
    outcome: "INSUFFICIENT_STOCK",
    sku: "IRIS-JUICE-001",
    productName: "น้ำส้ม",
  });
});

test("addLineCartItem hides provider errors and rejects malformed rows", async () => {
  await assert.rejects(
    addLineCartItem(
      async () => ({ data: null, error: { message: "private database detail" } }),
      {
        webhookEventId: "01LINEPRODUCTQATEST00000001",
        lineUserId: "U22222222222222222222222222222222",
        sku: "IRIS-WATER-001",
        quantityCartons: 1,
      },
    ),
    LineCartError,
  );

  await assert.rejects(
    addLineCartItem(
      async () => ({
        data: [
          {
            outcome: "ADDED",
            cart_id: "not-a-uuid",
            sku: "IRIS-WATER-001",
            product_name: "น้ำแร่ธรรมชาติ",
            item_quantity_cartons: 1,
            cart_quantity_cartons: 1,
            cart_total_thb: "180.00",
          },
        ],
        error: null,
      }),
      {
        webhookEventId: "01LINEPRODUCTQATEST00000001",
        lineUserId: "U22222222222222222222222222222222",
        sku: "IRIS-WATER-001",
        quantityCartons: 1,
      },
    ),
    LineCartError,
  );
});
