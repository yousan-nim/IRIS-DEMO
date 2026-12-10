import assert from "node:assert/strict";
import test from "node:test";
import type OpenAI from "openai";
import { AIProviderError, createLlm } from "./factory.ts";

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
};

function toolCallResponse(
  id: string,
  callId: string,
  argumentsJson: string,
): Pick<OpenAI.Responses.Response, "id" | "output" | "output_text"> {
  return {
    id,
    output: [
      {
        type: "function_call",
        name: "search_products",
        call_id: callId,
        arguments: argumentsJson,
      },
    ],
    output_text: "",
  };
}

function finalResponse(
  id: string,
  answer: string,
): Pick<OpenAI.Responses.Response, "id" | "output" | "output_text"> {
  return { id, output: [], output_text: answer };
}

test("createLlm returns an assistant grounded by the registered product tool", async () => {
  const requests: OpenAI.Responses.ResponseCreateParamsNonStreaming[] = [];
  const responses = [
    toolCallResponse(
      "resp_tool",
      "call_1",
      JSON.stringify({
        query: "ชาเขียว",
        maxPriceThb: 500,
        inStockOnly: true,
        limit: 5,
      }),
    ),
    finalResponse(
      "resp_final",
      "มีชาเขียวมะลิ ราคา 420 บาทต่อกล่อง เหลือ 48 กล่อง",
    ),
  ];
  const llm = createLlm({
    model: "test-model",
    createResponse: async (request) => {
      requests.push(request);
      const response = responses.shift();
      assert.ok(response);
      return response;
    },
  });

  const result = await llm.answerProductQuestion(
    "มีชาเขียวราคาไม่เกิน 500 บาทไหม",
    async () => ({ data: [databaseRow], error: null }),
  );

  assert.equal(
    result.answer,
    "มีชาเขียวมะลิ ราคา 420 บาทต่อกล่อง เหลือ 48 กล่อง",
  );
  assert.equal(result.responseId, "resp_final");
  assert.equal(result.model, "test-model");
  assert.equal(result.toolCalls, 1);
  assert.equal(result.products[0]?.sku, "IRIS-TEA-001");
  assert.equal(requests.length, 2);
  assert.equal(requests[0]?.store, false);
  assert.deepEqual(requests[0]?.include, ["reasoning.encrypted_content"]);
  assert.equal(requests[0]?.tool_choice, "required");
  assert.equal(requests[1]?.tool_choice, "auto");

  const tool = requests[0]?.tools?.[0];
  assert.equal(tool?.type, "function");
  assert.equal(tool?.type === "function" ? tool.strict : null, true);

  const continuation = requests[1]?.input;
  assert.ok(Array.isArray(continuation));
  assert.ok(continuation.some((item) => item.type === "function_call"));
  assert.ok(
    continuation.some((item) => item.type === "function_call_output"),
  );
});

test("factory assistant rejects unsafe model tool arguments", async () => {
  const llm = createLlm({
    model: "test-model",
    createResponse: async () =>
      toolCallResponse(
        "resp_bad",
        "call_bad",
        JSON.stringify({
          query: null,
          maxPriceThb: null,
          inStockOnly: false,
          limit: 1_000,
        }),
      ),
  });

  await assert.rejects(
    llm.answerProductQuestion("มีสินค้าอะไรบ้าง", async () => ({
      data: [],
      error: null,
    })),
    AIProviderError,
  );
});

test("factory assistant stops a model that keeps requesting tools", async () => {
  let requestCount = 0;
  const llm = createLlm({
    model: "test-model",
    createResponse: async () => {
      requestCount += 1;
      return toolCallResponse(
        `resp_${requestCount}`,
        `call_${requestCount}`,
        JSON.stringify({
          query: null,
          maxPriceThb: null,
          inStockOnly: true,
          limit: 10,
        }),
      );
    },
  });

  await assert.rejects(
    llm.answerProductQuestion("สินค้าที่ถูกที่สุดคืออะไร", async () => ({
      data: [databaseRow],
      error: null,
    })),
    AIProviderError,
  );
  assert.equal(requestCount, 4);
});
