import assert from "node:assert/strict";
import test from "node:test";
import type { ProductCatalogProduct } from "./product-catalog.ts";
import { filterCatalogProducts } from "./product-filter.ts";

const products = [
  { sku: "IRIS-TEA-001", category: "ชา" },
  { sku: "IRIS-WATER-001", category: "น้ำดื่ม" },
  { sku: "IRIS-WATER-002", category: "น้ำดื่ม" },
] as ProductCatalogProduct[];

test("filterCatalogProducts returns every product when no category is selected", () => {
  assert.equal(filterCatalogProducts(products, null), products);
});

test("filterCatalogProducts returns only exact category matches", () => {
  assert.deepEqual(
    filterCatalogProducts(products, "น้ำดื่ม").map((product) => product.sku),
    ["IRIS-WATER-001", "IRIS-WATER-002"],
  );
  assert.deepEqual(filterCatalogProducts(products, "น้ำ"), []);
});
