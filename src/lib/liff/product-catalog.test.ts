import assert from "node:assert/strict";
import test from "node:test";
import {
  getProductCatalog,
  ProductCatalogError,
  type ProductCatalogFetcher,
} from "./product-catalog.ts";

const water = {
  sku: "IRIS-WATER-001",
  name: "น้ำแร่ธรรมชาติ",
  brand: "IRIS Pure",
  category: "น้ำดื่ม",
  description: "น้ำแร่ธรรมชาติรสนุ่ม",
  package_size: "600 มล. ต่อขวด",
  price_per_carton: 180,
  stock_cartons: 120,
  is_active: true,
};

test("getProductCatalog validates, sorts, and groups active products", async () => {
  const fetcher: ProductCatalogFetcher = async () => ({
    data: [
      {
        ...water,
        sku: "IRIS-MISC-001",
        name: "สินค้าไม่ระบุหมวด",
        brand: null,
        category: null,
        description: null,
        package_size: null,
        price_per_carton: 50,
        stock_cartons: 0,
      },
      {
        ...water,
        sku: "IRIS-TEA-001",
        name: "ชาเขียวมะลิ",
        brand: "IRIS Tea",
        category: "ชาพร้อมดื่ม",
        price_per_carton: 420,
        stock_cartons: 4,
      },
      water,
      {
        ...water,
        sku: "IRIS-WATER-002",
        name: "น้ำดื่ม",
        stock_cartons: 0,
      },
    ],
    error: null,
  });

  const catalog = await getProductCatalog(fetcher);

  assert.deepEqual(catalog.categories, [
    { name: "ชาพร้อมดื่ม", productCount: 1 },
    { name: "น้ำดื่ม", productCount: 2 },
    { name: "อื่น ๆ", productCount: 1 },
  ]);
  assert.deepEqual(
    catalog.products.map((product) => ({
      sku: product.sku,
      category: product.category,
      isInStock: product.isInStock,
    })),
    [
      { sku: "IRIS-TEA-001", category: "ชาพร้อมดื่ม", isInStock: true },
      { sku: "IRIS-WATER-002", category: "น้ำดื่ม", isInStock: false },
      { sku: "IRIS-WATER-001", category: "น้ำดื่ม", isInStock: true },
      { sku: "IRIS-MISC-001", category: "อื่น ๆ", isInStock: false },
    ],
  );
  assert.deepEqual(catalog.products[2], {
    sku: "IRIS-WATER-001",
    name: "น้ำแร่ธรรมชาติ",
    brand: "IRIS Pure",
    category: "น้ำดื่ม",
    description: "น้ำแร่ธรรมชาติรสนุ่ม",
    packageSize: "600 มล. ต่อขวด",
    pricePerCarton: 180,
    stockCartons: 120,
    isInStock: true,
  });
});

test("getProductCatalog groups null and blank categories under other", async () => {
  const catalog = await getProductCatalog(async () => ({
    data: [
      { ...water, sku: "IRIS-MISC-001", category: null },
      { ...water, sku: "IRIS-MISC-002", category: "   " },
    ],
    error: null,
  }));

  assert.deepEqual(catalog.categories, [
    { name: "อื่น ๆ", productCount: 2 },
  ]);
  assert.deepEqual(
    catalog.products.map((product) => product.category),
    ["อื่น ๆ", "อื่น ๆ"],
  );
});

test("getProductCatalog rejects inactive, oversized, and malformed results", async () => {
  const invalidResults = [
    { data: [{ ...water, is_active: false }], error: null },
    { data: [{ ...water, price_per_carton: "180" }], error: null },
    { data: Array.from({ length: 101 }, () => water), error: null },
    { data: null, error: { message: "private database detail" } },
  ];

  for (const result of invalidResults) {
    await assert.rejects(
      getProductCatalog(async () => result),
      (error: unknown) => {
        assert.ok(error instanceof ProductCatalogError);
        assert.doesNotMatch(error.message, /private database detail/);
        return true;
      },
    );
  }
});

test("getProductCatalog hides unexpected provider failures", async () => {
  await assert.rejects(
    getProductCatalog(async () => {
      throw new Error("network connection detail");
    }),
    (error: unknown) => {
      assert.ok(error instanceof ProductCatalogError);
      assert.doesNotMatch(error.message, /network connection detail/);
      return true;
    },
  );
});
