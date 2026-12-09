import assert from "node:assert/strict";
import test from "node:test";
import {
  ensureLineAccount,
  getLineCart,
  LiffCartError,
  setLineCartItemQuantity,
} from "./cart.ts";

const lineUserId = "U66666666666666666666666666666666";

test("ensureLineAccount calls the server RPC and validates its UUID", async () => {
  let capturedName = "";
  let capturedArguments: Record<string, unknown> = {};

  const accountId = await ensureLineAccount(async (name, args) => {
    capturedName = name;
    capturedArguments = args;
    return {
      data: "60000000-0000-4000-8000-000000000001",
      error: null,
    };
  }, lineUserId);

  assert.equal(accountId, "60000000-0000-4000-8000-000000000001");
  assert.equal(capturedName, "ensure_line_account");
  assert.deepEqual(capturedArguments, { p_line_user_id: lineUserId });
});

test("getLineCart maps validated rows and calculates aggregate totals", async () => {
  const cart = await getLineCart(async () => ({
    data: [
      {
        sku: "IRIS-WATER-001",
        product_name: "น้ำแร่ธรรมชาติ",
        package_size: "600 มล. ต่อขวด",
        unit_price_thb: 180,
        quantity_cartons: 2,
        stock_cartons: 120,
        is_available: true,
        line_total_thb: 360,
      },
      {
        sku: "IRIS-TEA-001",
        product_name: "ชาเขียวมะลิ",
        package_size: null,
        unit_price_thb: 420,
        quantity_cartons: 1,
        stock_cartons: 0,
        is_available: false,
        line_total_thb: 420,
      },
    ],
    error: null,
  }), lineUserId);

  assert.deepEqual(cart, {
    items: [
      {
        sku: "IRIS-WATER-001",
        name: "น้ำแร่ธรรมชาติ",
        packageSize: "600 มล. ต่อขวด",
        unitPriceThb: 180,
        quantityCartons: 2,
        stockCartons: 120,
        isAvailable: true,
        lineTotalThb: 360,
      },
      {
        sku: "IRIS-TEA-001",
        name: "ชาเขียวมะลิ",
        packageSize: null,
        unitPriceThb: 420,
        quantityCartons: 1,
        stockCartons: 0,
        isAvailable: false,
        lineTotalThb: 420,
      },
    ],
    totalQuantityCartons: 3,
    totalThb: 780,
  });
});

test("setLineCartItemQuantity maps stable database outcomes", async () => {
  let capturedArguments: Record<string, unknown> = {};
  const result = await setLineCartItemQuantity(
    async (_name, args) => {
      capturedArguments = args;
      return {
        data: [
          {
            outcome: "UPDATED",
            item_quantity_cartons: 3,
            cart_quantity_cartons: 5,
            cart_total_thb: 960,
          },
        ],
        error: null,
      };
    },
    { lineUserId, sku: "IRIS-WATER-001", quantityCartons: 3 },
  );

  assert.deepEqual(capturedArguments, {
    p_line_user_id: lineUserId,
    p_sku: "IRIS-WATER-001",
    p_quantity_cartons: 3,
  });
  assert.deepEqual(result, {
    outcome: "UPDATED",
    itemQuantityCartons: 3,
    cartQuantityCartons: 5,
    cartTotalThb: 960,
  });
});

test("LIFF cart adapter hides RPC errors and malformed data", async () => {
  await assert.rejects(
    getLineCart(
      async () => ({ data: null, error: { message: "private database detail" } }),
      lineUserId,
    ),
    LiffCartError,
  );

  await assert.rejects(
    getLineCart(
      async () => ({
        data: [{ sku: "IRIS-WATER-001", product_name: "broken" }],
        error: null,
      }),
      lineUserId,
    ),
    LiffCartError,
  );

  await assert.rejects(
    setLineCartItemQuantity(
      async () => ({ data: [], error: null }),
      { lineUserId, sku: "IRIS-WATER-001", quantityCartons: 1_000 },
    ),
    LiffCartError,
  );
});
