import assert from "node:assert/strict";
import test from "node:test";
import type { ProductCatalog } from "./product-catalog.ts";
import {
  handleGetProductCatalogRequest,
  type ProductCatalogHandlerDependencies,
} from "./product-catalog-handler.ts";

const origin = "https://iris.yousan-nim.com";
const lineUserId = "U66666666666666666666666666666666";
const catalog: ProductCatalog = {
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
};

function request(cookie?: string): Request {
  const headers = new Headers();
  if (cookie !== undefined) {
    headers.set("cookie", cookie);
  }

  return new Request(`${origin}/api/v1/products`, { headers });
}

function dependencies(
  overrides: Partial<ProductCatalogHandlerDependencies> = {},
): ProductCatalogHandlerDependencies {
  return {
    readSession: () => lineUserId,
    listProducts: async () => catalog,
    ...overrides,
  };
}

async function errorCode(response: Response): Promise<string> {
  const body = (await response.json()) as { error: { code: string } };
  return body.error.code;
}

test("GET products requires a signed session and returns a private response", async () => {
  let sessionToken = "";
  let catalogReads = 0;
  const response = await handleGetProductCatalogRequest(
    request("iris_line_session=signed-session"),
    dependencies({
      readSession: (token) => {
        sessionToken = token;
        return lineUserId;
      },
      listProducts: async () => {
        catalogReads += 1;
        return catalog;
      },
    }),
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(sessionToken, "signed-session");
  assert.equal(catalogReads, 1);
  assert.deepEqual(await response.json(), { data: catalog });
});

test("GET products rejects missing, duplicated, and invalid sessions", async () => {
  let catalogReads = 0;
  const privateDependencies = dependencies({
    listProducts: async () => {
      catalogReads += 1;
      return catalog;
    },
  });
  const missing = await handleGetProductCatalogRequest(
    request(),
    privateDependencies,
  );
  const duplicated = await handleGetProductCatalogRequest(
    request("iris_line_session=one; iris_line_session=two"),
    dependencies({
      readSession: (token) =>
        token === "one"
          ? lineUserId
          : "U77777777777777777777777777777777",
      listProducts: privateDependencies.listProducts,
    }),
  );
  const invalid = await handleGetProductCatalogRequest(
    request("iris_line_session=forged"),
    dependencies({
      readSession: () => {
        throw new Error("signature detail");
      },
      listProducts: privateDependencies.listProducts,
    }),
  );

  for (const response of [missing, duplicated, invalid]) {
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(await errorCode(response), "UNAUTHORIZED");
  }
  assert.equal(catalogReads, 0);
});

test("GET products hides catalog provider errors", async () => {
  const response = await handleGetProductCatalogRequest(
    request("iris_line_session=signed-session"),
    dependencies({
      listProducts: async () => {
        throw new Error("private database detail");
      },
    }),
  );

  assert.equal(response.status, 500);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const body = (await response.json()) as {
    error: { code: string; message: string };
  };
  assert.equal(body.error.code, "PRODUCT_CATALOG_FAILED");
  assert.doesNotMatch(JSON.stringify(body), /private database detail/);
});
