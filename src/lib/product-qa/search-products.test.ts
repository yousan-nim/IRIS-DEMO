import assert from "node:assert/strict";
import test from "node:test";
import { ProductSearchError, searchProducts } from "./search-products.ts";

const databaseRow = {
  id: 2,
  sku: "IRIS-TEA-001",
  name: "ชาเขียวมะลิ",
  brand: "IRIS Tea",
  category: "ชาพร้อมดื่ม",
  description: "ชาเขียวพร้อมดื่ม",
  package_size: "350 มล. ต่อขวด",
  units_per_carton: 24,
  ingredients: "น้ำ, สารสกัดชาเขียว",
  allergen_information: "โปรดตรวจฉลากสินค้าจริง",
  storage_instructions: "เก็บในที่แห้งและเย็น",
  country_of_origin: "ประเทศไทย",
  price_per_carton: 420,
  stock_cartons: 48,
  stock_checked_at: "2026-12-08T00:00:00.000Z",
  relevance: 1,
};

test("searchProducts maps validated RPC rows to the public API shape", async () => {
  let capturedName = "";
  let capturedArguments: Record<string, unknown> = {};
  const products = await searchProducts(
    async (name, args) => {
      capturedName = name;
      capturedArguments = args;
      return { data: [databaseRow], error: null };
    },
    { query: "ชาเขียว", maxPriceThb: 500, inStockOnly: true, limit: 5 },
  );

  assert.equal(capturedName, "search_products");
  assert.deepEqual(capturedArguments, {
    p_query: "ชาเขียว",
    p_max_price_thb: 500,
    p_in_stock_only: true,
    p_limit: 5,
  });
  assert.deepEqual(products, [
    {
      id: 2,
      sku: "IRIS-TEA-001",
      name: "ชาเขียวมะลิ",
      brand: "IRIS Tea",
      category: "ชาพร้อมดื่ม",
      description: "ชาเขียวพร้อมดื่ม",
      packageSize: "350 มล. ต่อขวด",
      unitsPerCarton: 24,
      ingredients: "น้ำ, สารสกัดชาเขียว",
      allergenInformation: "โปรดตรวจฉลากสินค้าจริง",
      storageInstructions: "เก็บในที่แห้งและเย็น",
      countryOfOrigin: "ประเทศไทย",
      pricePerCarton: 420,
      stockCartons: 48,
      stockCheckedAt: "2026-12-08T00:00:00.000Z",
    },
  ]);
});

test("searchProducts hides database details when RPC or row validation fails", async () => {
  await assert.rejects(
    searchProducts(async () => ({ data: null, error: { message: "private database detail" } }), {
      query: null,
      maxPriceThb: null,
      inStockOnly: false,
      limit: 5,
    }),
    ProductSearchError,
  );

  await assert.rejects(
    searchProducts(async () => ({ data: [{ ...databaseRow, price_per_carton: "420" }], error: null }), {
      query: null,
      maxPriceThb: null,
      inStockOnly: false,
      limit: 5,
    }),
    ProductSearchError,
  );
});
