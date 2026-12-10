import assert from "node:assert/strict";
import test from "node:test";
import {
  createSearchProductsTool,
  parseSearchProductsInput,
  ProductSearchError,
  ToolArgumentsError,
} from "./search-products.ts";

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
  image_path: "products/iris-tea-001.jpg",
  is_active: true,
  relevance: 1,
};

test("search_products tool validates arguments and maps RPC rows", async () => {
  let capturedName = "";
  let capturedArguments: Record<string, unknown> = {};
  const tool = createSearchProductsTool(async (name, args) => {
    capturedName = name;
    capturedArguments = args;
    return { data: [databaseRow], error: null };
  });

  const products = await tool.execute(
    JSON.stringify({
      query: "ชาเขียว",
      maxPriceThb: 500,
      inStockOnly: true,
      limit: 5,
    }),
  );

  assert.equal(tool.definition.name, "search_products");
  assert.equal(tool.definition.strict, true);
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
      imagePath: "products/iris-tea-001.jpg",
      isActive: true,
    },
  ]);
});

test("search_products parser accepts only the strict tool shape", () => {
  assert.deepEqual(
    parseSearchProductsInput({
      query: "  กาแฟอาราบิก้า  ",
      maxPriceThb: 800,
      inStockOnly: true,
      limit: 5,
    }),
    {
      query: "กาแฟอาราบิก้า",
      maxPriceThb: 800,
      inStockOnly: true,
      limit: 5,
    },
  );

  for (const input of [
    { query: "ชา", maxPriceThb: null, inStockOnly: false },
    { query: "ชา", maxPriceThb: -1, inStockOnly: false, limit: 5 },
    { query: "ชา", maxPriceThb: null, inStockOnly: "yes", limit: 5 },
    { query: "ชา", maxPriceThb: null, inStockOnly: false, limit: 11 },
    {
      query: "ชา",
      maxPriceThb: null,
      inStockOnly: false,
      limit: 5,
      sql: "select *",
    },
  ]) {
    assert.throws(() => parseSearchProductsInput(input), ToolArgumentsError);
  }
});

test("search_products tool hides database and row validation details", async () => {
  const providerFailure = createSearchProductsTool(async () => ({
    data: null,
    error: { message: "private database detail" },
  }));
  await assert.rejects(
    providerFailure.execute(
      JSON.stringify({
        query: null,
        maxPriceThb: null,
        inStockOnly: false,
        limit: 5,
      }),
    ),
    ProductSearchError,
  );

  const malformedRow = createSearchProductsTool(async () => ({
    data: [{ ...databaseRow, price_per_carton: "420" }],
    error: null,
  }));
  await assert.rejects(
    malformedRow.execute(
      JSON.stringify({
        query: null,
        maxPriceThb: null,
        inStockOnly: false,
        limit: 5,
      }),
    ),
    ProductSearchError,
  );

  for (const unsafeRow of [
    { ...databaseRow, image_path: "../private/key.jpg" },
    { ...databaseRow, image_path: "https://attacker.example/image.jpg" },
    { ...databaseRow, is_active: false },
  ]) {
    const unsafeProduct = createSearchProductsTool(async () => ({
      data: [unsafeRow],
      error: null,
    }));
    await assert.rejects(
      unsafeProduct.execute(
        JSON.stringify({
          query: null,
          maxPriceThb: null,
          inStockOnly: false,
          limit: 5,
        }),
      ),
      ProductSearchError,
    );
  }
});
