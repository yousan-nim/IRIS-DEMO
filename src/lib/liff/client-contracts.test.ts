import assert from "node:assert/strict";
import test from "node:test";
import {
  parseCartApiResponse,
  parseLiffApiError,
  parsePlacedOrderApiResponse,
  parseProductCatalogApiResponse,
  parseShippingAddressApiResponse,
} from "./client-contracts.ts";

test("parseShippingAddressApiResponse accepts a saved or missing LINE address", () => {
  const address = {
    recipientName: "สมชาย ใจดี",
    phone: "0812345678",
    addressLine1: "99 ถนนสุขุมวิท",
    addressLine2: null,
    subdistrict: "คลองเตย",
    district: "คลองเตย",
    province: "กรุงเทพมหานคร",
    postalCode: "10110",
  };

  assert.deepEqual(
    parseShippingAddressApiResponse({ data: { address } }),
    address,
  );
  assert.equal(
    parseShippingAddressApiResponse({ data: { address: null } }),
    null,
  );
});

test("parseShippingAddressApiResponse rejects malformed personal data", () => {
  for (const value of [
    null,
    { data: {} },
    { data: { address: { recipientName: "Incomplete" } } },
    {
      data: {
        address: {
          recipientName: "สมชาย ใจดี",
          phone: "<script>",
          addressLine1: "99 ถนนสุขุมวิท",
          addressLine2: null,
          subdistrict: "คลองเตย",
          district: "คลองเตย",
          province: "กรุงเทพมหานคร",
          postalCode: "10110",
        },
      },
    },
  ]) {
    assert.throws(() => parseShippingAddressApiResponse(value));
  }
});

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

test("parsePlacedOrderApiResponse accepts the documented checkout envelope", () => {
  assert.deepEqual(
    parsePlacedOrderApiResponse({
      data: {
        orderId: "20000000-0000-4000-8000-000000000001",
        orderNumber: "ORD-20261210-00000001",
        status: "confirmed",
        paymentMethod: "cod",
        totalThb: 360,
        placedAt: "2026-12-10T12:00:00.000Z",
      },
    }),
    {
      orderId: "20000000-0000-4000-8000-000000000001",
      orderNumber: "ORD-20261210-00000001",
      status: "confirmed",
      paymentMethod: "cod",
      totalThb: 360,
      placedAt: "2026-12-10T12:00:00.000Z",
    },
  );
});

test("parsePlacedOrderApiResponse rejects malformed checkout results", () => {
  for (const value of [
    null,
    { data: null },
    { data: { orderId: "attacker" } },
    {
      data: {
        orderId: "20000000-0000-4000-8000-000000000001",
        orderNumber: "attacker-controlled",
        status: "confirmed",
        paymentMethod: "cod",
        totalThb: 360,
        placedAt: "2026-12-10T12:00:00.000Z",
      },
    },
  ]) {
    assert.throws(() => parsePlacedOrderApiResponse(value));
  }
});

test("parseProductCatalogApiResponse accepts a grouped catalog", () => {
  const response = {
    data: {
      products: [
        {
          sku: "IRIS-WATER-001",
          name: "น้ำแร่ธรรมชาติ",
          brand: "IRIS Pure",
          category: "น้ำดื่ม",
          description: "น้ำแร่ธรรมชาติรสนุ่ม",
          packageSize: "600 มล. ต่อขวด",
          pricePerCarton: 180,
          stockCartons: 120,
          isInStock: true,
        },
      ],
      categories: [{ name: "น้ำดื่ม", productCount: 1 }],
    },
  };

  assert.deepEqual(parseProductCatalogApiResponse(response), response.data);
});

test("parseProductCatalogApiResponse rejects malformed or inconsistent groups", () => {
  const product = {
    sku: "IRIS-WATER-001",
    name: "น้ำแร่ธรรมชาติ",
    brand: "IRIS Pure",
    category: "น้ำดื่ม",
    description: null,
    packageSize: null,
    pricePerCarton: 180,
    stockCartons: 0,
    isInStock: false,
  };

  for (const value of [
    null,
    { data: { products: Array.from({ length: 101 }, () => product), categories: [] } },
    { data: { products: [{ ...product, isInStock: true }], categories: [{ name: "น้ำดื่ม", productCount: 1 }] } },
    { data: { products: [product], categories: [{ name: "น้ำดื่ม", productCount: 2 }] } },
  ]) {
    assert.throws(() => parseProductCatalogApiResponse(value));
  }
});
