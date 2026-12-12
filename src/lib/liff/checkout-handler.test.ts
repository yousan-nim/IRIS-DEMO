import assert from "node:assert/strict";
import test from "node:test";
import type {
  LiffCheckoutInput,
  LiffCheckoutResult,
} from "./checkout.ts";
import {
  handleCreateLineOrderRequest,
  type LiffCheckoutHandlerDependencies,
} from "./checkout-handler.ts";
import type { LiffShippingAddress } from "./shipping-address.ts";

const origin = "https://iris.yousan-nim.com";
const lineUserId = "U77777777777777777777777777777777";
const validBody = {
  requestId: "70000000-0000-4000-8000-000000000001",
  recipientName: "  สมชาย ใจดี  ",
  phone: " 0812345678 ",
  addressLine1: " 99 ถนนสุขุมวิท ",
  addressLine2: "  ",
  subdistrict: " คลองเตย ",
  district: " คลองเตย ",
  province: " กรุงเทพมหานคร ",
  postalCode: "10110",
  notes: " โทรก่อนจัดส่ง ",
};

const created: LiffCheckoutResult = {
  outcome: "CREATED",
  order: {
    orderId: "20000000-0000-4000-8000-000000000001",
    orderNumber: "ORD-20261210-00000001",
    status: "confirmed",
    paymentMethod: "cod",
    totalThb: 360,
    placedAt: "2026-12-10T12:00:00.000Z",
  },
};

function request(
  body: unknown,
  options: {
    cookie?: string;
    requestOrigin?: string | null;
    contentType?: string;
  } = {},
): Request {
  const headers = new Headers({
    "content-type": options.contentType ?? "application/json",
  });
  if (options.requestOrigin !== null) {
    headers.set("origin", options.requestOrigin ?? origin);
  }
  if (options.cookie !== undefined) {
    headers.set("cookie", options.cookie);
  }
  return new Request(`${origin}/api/v1/orders`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function dependencies(
  overrides: Partial<LiffCheckoutHandlerDependencies> = {},
): LiffCheckoutHandlerDependencies {
  return {
    readSession: () => lineUserId,
    allowRequest: () => true,
    createOrder: async () => created,
    saveShippingAddress: async (_userId, address) => address,
    ...overrides,
  };
}

async function errorCode(response: Response): Promise<string> {
  const body = (await response.json()) as { error: { code: string } };
  return body.error.code;
}

test("checkout creates an order for the signed LINE owner with normalized PII", async () => {
  let sessionToken = "";
  let capturedUser = "";
  let capturedInput: LiffCheckoutInput | null = null;
  let savedAddress: LiffShippingAddress | null = null;
  const response = await handleCreateLineOrderRequest(
    request(validBody, { cookie: "iris_line_session=signed-session" }),
    dependencies({
      readSession: (token) => {
        sessionToken = token;
        return lineUserId;
      },
      createOrder: async (userId, input) => {
        capturedUser = userId;
        capturedInput = input;
        return created;
      },
      saveShippingAddress: async (userId, address) => {
        assert.equal(userId, lineUserId);
        savedAddress = address;
        return address;
      },
    }),
  );

  assert.equal(response.status, 201);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(sessionToken, "signed-session");
  assert.equal(capturedUser, lineUserId);
  assert.deepEqual(capturedInput, {
    requestId: validBody.requestId,
    recipientName: "สมชาย ใจดี",
    phone: "0812345678",
    addressLine1: "99 ถนนสุขุมวิท",
    addressLine2: null,
    subdistrict: "คลองเตย",
    district: "คลองเตย",
    province: "กรุงเทพมหานคร",
    postalCode: "10110",
    notes: "โทรก่อนจัดส่ง",
  });
  assert.deepEqual(savedAddress, {
    recipientName: "สมชาย ใจดี",
    phone: "0812345678",
    addressLine1: "99 ถนนสุขุมวิท",
    addressLine2: null,
    subdistrict: "คลองเตย",
    district: "คลองเตย",
    province: "กรุงเทพมหานคร",
    postalCode: "10110",
  });
  assert.deepEqual(await response.json(), { data: created.order });
});

test("checkout returns a retryable failure when address sync fails after order creation", async () => {
  let createCalls = 0;
  const response = await handleCreateLineOrderRequest(
    request(validBody, { cookie: "iris_line_session=signed-session" }),
    dependencies({
      createOrder: async () => {
        createCalls += 1;
        return created;
      },
      saveShippingAddress: async () => {
        throw new Error("private sync detail");
      },
    }),
  );

  const body = await response.text();
  assert.equal(createCalls, 1);
  assert.equal(response.status, 500);
  assert.match(body, /ADDRESS_SYNC_FAILED/);
  assert.doesNotMatch(body, /private sync detail/);
});

test("checkout rejects cross-origin and unsigned requests", async () => {
  let createCalls = 0;
  const deps = dependencies({
    createOrder: async () => {
      createCalls += 1;
      return created;
    },
  });

  const crossOrigin = await handleCreateLineOrderRequest(
    request(validBody, {
      cookie: "iris_line_session=signed-session",
      requestOrigin: "https://attacker.example",
    }),
    deps,
  );
  const missingSession = await handleCreateLineOrderRequest(
    request(validBody),
    deps,
  );
  const invalidSession = await handleCreateLineOrderRequest(
    request(validBody, { cookie: "iris_line_session=forged" }),
    dependencies({
      readSession: () => {
        throw new Error("private signature detail");
      },
    }),
  );

  assert.equal(crossOrigin.status, 403);
  assert.equal(await errorCode(crossOrigin), "FORBIDDEN");
  assert.equal(missingSession.status, 401);
  assert.equal(await errorCode(missingSession), "UNAUTHORIZED");
  assert.equal(invalidSession.status, 401);
  assert.equal(createCalls, 0);
});

test("checkout strictly validates JSON fields before creating an order", async () => {
  let createCalls = 0;
  const deps = dependencies({
    createOrder: async () => {
      createCalls += 1;
      return created;
    },
  });

  for (const body of [
    { ...validBody, lineUserId },
    { ...validBody, postalCode: "not-postal" },
    { ...validBody, recipientName: "" },
    { ...validBody, phone: "<script>" },
  ]) {
    const response = await handleCreateLineOrderRequest(
      request(body, { cookie: "iris_line_session=signed-session" }),
      deps,
    );
    assert.equal(response.status, 400);
    assert.equal(await errorCode(response), "INVALID_REQUEST");
  }
  assert.equal(createCalls, 0);
});

test("checkout rate limits by verified LINE owner before parsing the body", async () => {
  let createCalls = 0;
  const response = await handleCreateLineOrderRequest(
    request(validBody, { cookie: "iris_line_session=signed-session" }),
    dependencies({
      allowRequest: () => false,
      createOrder: async () => {
        createCalls += 1;
        return created;
      },
    }),
  );

  assert.equal(response.status, 429);
  assert.equal(await errorCode(response), "RATE_LIMITED");
  assert.equal(createCalls, 0);
});

test("checkout maps cart conflicts and hides unexpected failures", async () => {
  const cases: Array<{
    result: LiffCheckoutResult;
    code: string;
  }> = [
    { result: { outcome: "EMPTY_CART" }, code: "EMPTY_CART" },
    {
      result: { outcome: "PRODUCT_UNAVAILABLE" },
      code: "PRODUCT_UNAVAILABLE",
    },
    {
      result: { outcome: "INSUFFICIENT_STOCK" },
      code: "INSUFFICIENT_STOCK",
    },
  ];

  for (const item of cases) {
    const response = await handleCreateLineOrderRequest(
      request(validBody, { cookie: "iris_line_session=signed-session" }),
      dependencies({ createOrder: async () => item.result }),
    );
    assert.equal(response.status, 409);
    assert.equal(await errorCode(response), item.code);
  }

  const failed = await handleCreateLineOrderRequest(
    request(validBody, { cookie: "iris_line_session=signed-session" }),
    dependencies({
      createOrder: async () => {
        throw new Error("private database detail");
      },
    }),
  );
  const failedText = await failed.text();
  assert.equal(failed.status, 500);
  assert.match(failedText, /ORDER_CREATE_FAILED/);
  assert.doesNotMatch(failedText, /private database detail/);
});
