import assert from "node:assert/strict";
import test from "node:test";
import {
  parseCartApiResponse,
  parseLiffApiError,
} from "./client-contracts.ts";

test("parseCartApiResponse accepts the documented cart envelope", () => {
  assert.deepEqual(
    parseCartApiResponse({
      data: {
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
        ],
        totalQuantityCartons: 2,
        totalThb: 360,
      },
    }),
    {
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
      ],
      totalQuantityCartons: 2,
      totalThb: 360,
    },
  );
});

test("parseCartApiResponse rejects malformed or inconsistent totals", () => {
  for (const value of [
    null,
    { data: { items: [], totalQuantityCartons: "0", totalThb: 0 } },
    {
      data: {
        items: [{ sku: "bad", name: "สินค้า" }],
        totalQuantityCartons: 0,
        totalThb: 0,
      },
    },
  ]) {
    assert.throws(() => parseCartApiResponse(value));
  }
});

test("parseLiffApiError returns only a bounded public message", () => {
  assert.equal(
    parseLiffApiError({
      error: { code: "INSUFFICIENT_STOCK", message: "สินค้าในสต็อกไม่เพียงพอ" },
    }),
    "สินค้าในสต็อกไม่เพียงพอ",
  );
  assert.equal(
    parseLiffApiError({ error: { code: "INTERNAL", message: "x".repeat(501) } }),
    null,
  );
});
