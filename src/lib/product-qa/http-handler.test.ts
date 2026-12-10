import assert from "node:assert/strict";
import test from "node:test";
import { AIProviderError } from "../../app/api/llm/factory.ts";
import { ProductSearchError } from "../../app/api/llm/tools/search-products.ts";
import { AuthError } from "./auth.ts";
import {
  handleProductQuestionRequest,
  type ProductQuestionHandlerDependencies,
} from "./http-handler.ts";

const answer = {
  answer: "ชาเขียวมะลิราคา 420 บาทต่อลัง",
  products: [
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
  ],
  responseId: "resp_test",
  model: "test-model",
  toolCalls: 1,
};

function request(body: string, authorization = "Bearer token") {
  return new Request("http://localhost/api/v1/product-questions", {
    method: "POST",
    headers: {
      authorization,
      "content-type": "application/json",
    },
    body,
  });
}

function dependencies(
  overrides: Partial<ProductQuestionHandlerDependencies> = {},
): ProductQuestionHandlerDependencies {
  return {
    authorize: async () => ({
      userId: "staff-1",
      rpc: async () => ({ data: [], error: null }),
    }),
    answer: async () => answer,
    rateLimiter: { consume: () => true },
    ...overrides,
  };
}

async function errorBody(response: Response) {
  return (await response.json()) as {
    error: { code: string; message: string };
  };
}

test("HTTP handler returns the documented success envelope", async () => {
  let capturedQuestion = "";
  let capturedHeader: string | null = null;
  const response = await handleProductQuestionRequest(
    request(JSON.stringify({ question: "  ชาเขียวราคาเท่าไร  " })),
    dependencies({
      authorize: async (header) => {
        capturedHeader = header;
        return {
          userId: "staff-1",
          rpc: async () => ({ data: [], error: null }),
        };
      },
      answer: async (question) => {
        capturedQuestion = question;
        return answer;
      },
    }),
  );

  assert.equal(response.status, 200);
  assert.equal(capturedHeader, "Bearer token");
  assert.equal(capturedQuestion, "ชาเขียวราคาเท่าไร");
  assert.deepEqual(await response.json(), {
    data: {
      answer: answer.answer,
      products: answer.products,
      responseId: answer.responseId,
    },
    meta: { model: answer.model, toolCalls: answer.toolCalls },
  });
});

test("HTTP handler distinguishes invalid JSON and invalid request fields", async () => {
  const malformed = await handleProductQuestionRequest(
    request("{"),
    dependencies(),
  );
  assert.equal(malformed.status, 400);
  assert.equal((await errorBody(malformed)).error.code, "INVALID_JSON");

  const invalid = await handleProductQuestionRequest(
    request(JSON.stringify({ question: "", extra: true })),
    dependencies(),
  );
  assert.equal(invalid.status, 422);
  assert.equal((await errorBody(invalid)).error.code, "VALIDATION_ERROR");
});

test("HTTP handler maps authentication and rate-limit failures", async () => {
  const unauthorized = await handleProductQuestionRequest(
    request(JSON.stringify({ question: "สินค้าอะไรบ้าง" }), ""),
    dependencies({
      authorize: async () => {
        throw new AuthError("UNAUTHENTICATED", "A valid bearer access token is required.");
      },
    }),
  );
  assert.equal(unauthorized.status, 401);
  assert.equal((await errorBody(unauthorized)).error.code, "UNAUTHENTICATED");

  const forbidden = await handleProductQuestionRequest(
    request(JSON.stringify({ question: "สินค้าอะไรบ้าง" })),
    dependencies({
      authorize: async () => {
        throw new AuthError("FORBIDDEN", "Staff access is required.");
      },
    }),
  );
  assert.equal(forbidden.status, 403);
  assert.equal((await errorBody(forbidden)).error.code, "FORBIDDEN");

  const limited = await handleProductQuestionRequest(
    request(JSON.stringify({ question: "สินค้าอะไรบ้าง" })),
    dependencies({ rateLimiter: { consume: () => false } }),
  );
  assert.equal(limited.status, 429);
  assert.equal((await errorBody(limited)).error.code, "RATE_LIMITED");
});

test("HTTP handler hides database, AI, and unexpected error details", async () => {
  const cases = [
    {
      error: new ProductSearchError(),
      status: 502,
      code: "PRODUCT_SEARCH_FAILED",
    },
    { error: new AIProviderError(), status: 502, code: "AI_PROVIDER_ERROR" },
    { error: new Error("private detail"), status: 500, code: "INTERNAL_ERROR" },
  ];

  for (const testCase of cases) {
    const response = await handleProductQuestionRequest(
      request(JSON.stringify({ question: "สินค้าอะไรบ้าง" })),
      dependencies({
        answer: async () => {
          throw testCase.error;
        },
      }),
    );
    const body = await errorBody(response);
    assert.equal(response.status, testCase.status);
    assert.equal(body.error.code, testCase.code);
    assert.doesNotMatch(body.error.message, /private detail/i);
  }
});
