import assert from "node:assert/strict";
import test from "node:test";
import type { LiffCart } from "./cart.ts";
import {
  handleDeleteCartItemRequest,
  handleGetCartRequest,
  handlePatchCartItemRequest,
  type LiffCartHandlerDependencies,
} from "./cart-handler.ts";

const lineUserId = "U66666666666666666666666666666666";
const origin = "https://iris.yousan-nim.com";
const populatedCart: LiffCart = {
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
};

function request(
  method: "GET" | "PATCH" | "DELETE",
  options: { body?: unknown; cookie?: string; requestOrigin?: string } = {},
) {
  const headers = new Headers();
  if (options.cookie !== undefined) {
    headers.set("cookie", options.cookie);
  }
  if (method !== "GET") {
    headers.set("origin", options.requestOrigin ?? origin);
  }
  let body: string | undefined;
  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(options.body);
  }

  return new Request(`${origin}/api/v1/cart`, { method, headers, body });
}

function dependencies(
  overrides: Partial<LiffCartHandlerDependencies> = {},
): LiffCartHandlerDependencies {
  return {
    readSession: () => lineUserId,
    getCart: async () => populatedCart,
    setQuantity: async () => ({
      outcome: "UPDATED",
      itemQuantityCartons: 2,
      cartQuantityCartons: 2,
      cartTotalThb: 360,
    }),
    ...overrides,
  };
}

async function errorCode(response: Response): Promise<string> {
  const body = (await response.json()) as { error: { code: string } };
  return body.error.code;
}

test("GET cart derives the owner from the signed cookie", async () => {
  let sessionToken = "";
  let requestedUser = "";
  const response = await handleGetCartRequest(
    request("GET", { cookie: "iris_line_session=signed-session" }),
    dependencies({
      readSession: (token) => {
        sessionToken = token;
        return lineUserId;
      },
      getCart: async (userId) => {
        requestedUser = userId;
        return populatedCart;
      },
    }),
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(sessionToken, "signed-session");
  assert.equal(requestedUser, lineUserId);
  assert.deepEqual(await response.json(), { data: populatedCart });
});

test("cart routes reject missing or invalid sessions", async () => {
  const missing = await handleGetCartRequest(request("GET"), dependencies());
  const invalid = await handleGetCartRequest(
    request("GET", { cookie: "iris_line_session=bad" }),
    dependencies({
      readSession: () => {
        throw new Error("invalid signature detail");
      },
    }),
  );

  assert.equal(missing.status, 401);
  assert.equal(await errorCode(missing), "UNAUTHORIZED");
  assert.equal(invalid.status, 401);
  assert.equal(await errorCode(invalid), "UNAUTHORIZED");
});

test("GET cart ignores a stale legacy cookie when one valid session remains", async () => {
  let requestedUser = "";
  const response = await handleGetCartRequest(
    request("GET", {
      cookie:
        "iris_line_session=stale-legacy; " +
        "iris_line_session=current-signed-session",
    }),
    dependencies({
      readSession: (token) => {
        if (token !== "current-signed-session") {
          throw new Error("expired legacy session");
        }
        return lineUserId;
      },
      getCart: async (userId) => {
        requestedUser = userId;
        return populatedCart;
      },
    }),
  );

  assert.equal(response.status, 200);
  assert.equal(requestedUser, lineUserId);
  assert.deepEqual(await response.json(), { data: populatedCart });
});

test("GET cart rejects multiple valid sessions belonging to different users", async () => {
  let cartReads = 0;
  const response = await handleGetCartRequest(
    request("GET", {
      cookie: "iris_line_session=first; iris_line_session=second",
    }),
    dependencies({
      readSession: (token) =>
        token === "first"
          ? lineUserId
          : "U77777777777777777777777777777777",
      getCart: async () => {
        cartReads += 1;
        return populatedCart;
      },
    }),
  );

  assert.equal(response.status, 401);
  assert.equal(await errorCode(response), "UNAUTHORIZED");
  assert.equal(cartReads, 0);
});

test("PATCH cart item validates input, sets an absolute quantity, and refreshes", async () => {
  const inputs: Array<{
    lineUserId: string;
    sku: string;
    quantityCartons: number;
  }> = [];
  let reads = 0;
  const response = await handlePatchCartItemRequest(
    request("PATCH", {
      cookie: "iris_line_session=signed-session",
      body: { quantityCartons: 3 },
    }),
    "iris-water-001",
    dependencies({
      setQuantity: async (input) => {
        inputs.push(input);
        return {
          outcome: "UPDATED",
          itemQuantityCartons: 3,
          cartQuantityCartons: 3,
          cartTotalThb: 540,
        };
      },
      getCart: async () => {
        reads += 1;
        return { ...populatedCart, totalQuantityCartons: 3, totalThb: 540 };
      },
    }),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(inputs, [
    { lineUserId, sku: "IRIS-WATER-001", quantityCartons: 3 },
  ]);
  assert.equal(reads, 1);
  assert.deepEqual(await response.json(), {
    data: { ...populatedCart, totalQuantityCartons: 3, totalThb: 540 },
  });
});

test("PATCH cart item maps validation and stock conflicts", async () => {
  const invalid = await handlePatchCartItemRequest(
    request("PATCH", {
      cookie: "iris_line_session=signed-session",
      body: { quantityCartons: 0, lineUserId },
    }),
    "IRIS-WATER-001",
    dependencies(),
  );
  const stock = await handlePatchCartItemRequest(
    request("PATCH", {
      cookie: "iris_line_session=signed-session",
      body: { quantityCartons: 999 },
    }),
    "IRIS-WATER-001",
    dependencies({
      setQuantity: async () => ({ outcome: "INSUFFICIENT_STOCK" }),
    }),
  );

  assert.equal(invalid.status, 400);
  assert.equal(await errorCode(invalid), "INVALID_REQUEST");
  assert.equal(stock.status, 409);
  assert.equal(await errorCode(stock), "INSUFFICIENT_STOCK");
});

test("DELETE cart item is idempotent and refreshes the cart", async () => {
  const emptyCart: LiffCart = {
    items: [],
    totalQuantityCartons: 0,
    totalThb: 0,
  };
  const response = await handleDeleteCartItemRequest(
    request("DELETE", { cookie: "iris_line_session=signed-session" }),
    "IRIS-WATER-001",
    dependencies({
      setQuantity: async () => ({
        outcome: "REMOVED",
        itemQuantityCartons: null,
        cartQuantityCartons: 0,
        cartTotalThb: 0,
      }),
      getCart: async () => emptyCart,
    }),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: emptyCart });
});

test("cart mutations reject cross-origin requests", async () => {
  let mutationCalls = 0;
  const response = await handleDeleteCartItemRequest(
    request("DELETE", {
      cookie: "iris_line_session=signed-session",
      requestOrigin: "https://attacker.example",
    }),
    "IRIS-WATER-001",
    dependencies({
      setQuantity: async () => {
        mutationCalls += 1;
        return { outcome: "REMOVED", itemQuantityCartons: null, cartQuantityCartons: 0, cartTotalThb: 0 };
      },
    }),
  );

  assert.equal(response.status, 403);
  assert.equal(await errorCode(response), "FORBIDDEN");
  assert.equal(mutationCalls, 0);
});
