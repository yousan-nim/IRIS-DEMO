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
  name = "search_products",
): Pick<OpenAI.Responses.Response, "id" | "output" | "output_text"> {
  return {
    id,
    output: [
      {
        type: "function_call",
        name,
        call_id: callId,
        arguments: argumentsJson,
      },
    ],
    output_text: "",
  };
}

const lineContext = {
  webhookEventId: "01LINECOMMERCE000000000000001",
  lineUserId: "U22222222222222222222222222222222",
  checkoutConfirmed: false,
  conversation: {
    lastProductSkus: ["IRIS-WATER-001"],
    lastIntent: "PRODUCT_SEARCH" as const,
    pendingAction: null,
  },
};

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

test("LINE commerce registers exactly seven tools and resolves one recent product", async () => {
  const requests: OpenAI.Responses.ResponseCreateParamsNonStreaming[] = [];
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const responses = [
    toolCallResponse(
      "resp_add",
      "call_add",
      JSON.stringify({ sku: "IRIS-WATER-001", quantityCartons: 2 }),
      "add_to_cart",
    ),
    finalResponse("resp_final", "เพิ่มน้ำแร่ 2 ลังแล้ว ยอดรวม 360 บาทครับ"),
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

  const result = await llm.answerLineCommerceQuestion(
    "เอาสองลัง",
    async (name, args) => {
      rpcCalls.push({ name, args });
      return {
        data: [
          {
            outcome: "ADDED",
            cart_id: "40000000-0000-4000-8000-000000000001",
            sku: "IRIS-WATER-001",
            product_name: "น้ำแร่ธรรมชาติ",
            item_quantity_cartons: 2,
            cart_quantity_cartons: 2,
            cart_total_thb: 360,
          },
        ],
        error: null,
      };
    },
    lineContext,
  );

  assert.equal(requests[0]?.tool_choice, "auto");
  assert.deepEqual(
    requests[0]?.tools?.map((tool) => tool.type === "function" ? tool.name : ""),
    [
      "search_products",
      "get_cart",
      "add_to_cart",
      "remove_from_cart",
      "get_shipping_address",
      "save_shipping_address",
      "checkout_cart",
    ],
  );
  assert.deepEqual(rpcCalls, [
    {
      name: "change_line_cart_item_once",
      args: {
        p_webhook_event_id: lineContext.webhookEventId,
        p_line_user_id: lineContext.lineUserId,
        p_operation: "ADD",
        p_sku: "IRIS-WATER-001",
        p_quantity_cartons: 2,
      },
    },
  ]);
  assert.equal(result.responseKind, "CART_SUMMARY");
  assert.deepEqual(result.products, []);
  assert.deepEqual(result.contextUpdate, {
    lastProductSkus: ["IRIS-WATER-001"],
    lastIntent: "CART_UPDATE",
    pendingAction: null,
  });
});

test("LINE commerce suppresses product cards after an internal search and cart mutation", async () => {
  const responses = [
    toolCallResponse(
      "resp_search",
      "call_search",
      JSON.stringify({
        query: "น้ำแร่",
        maxPriceThb: null,
        inStockOnly: true,
        limit: 5,
      }),
    ),
    toolCallResponse(
      "resp_add",
      "call_add",
      JSON.stringify({ sku: "IRIS-WATER-001", quantityCartons: 2 }),
      "add_to_cart",
    ),
    finalResponse("resp_final", "เพิ่มน้ำแร่ 2 ลังแล้วครับ"),
  ];
  const llm = createLlm({
    model: "test-model",
    createResponse: async () => {
      const response = responses.shift();
      assert.ok(response);
      return response;
    },
  });

  const result = await llm.answerLineCommerceQuestion(
    "เอาน้ำแร่สองลัง",
    async (name) => {
      if (name === "search_products") {
        return { data: [databaseRow], error: null };
      }
      return {
        data: [
          {
            outcome: "ADDED",
            cart_id: "40000000-0000-4000-8000-000000000001",
            sku: "IRIS-WATER-001",
            product_name: "น้ำแร่ธรรมชาติ",
            item_quantity_cartons: 2,
            cart_quantity_cartons: 2,
            cart_total_thb: 360,
          },
        ],
        error: null,
      };
    },
    { ...lineContext, conversation: { ...lineContext.conversation, lastProductSkus: [] } },
  );

  assert.equal(result.responseKind, "CART_SUMMARY");
  assert.deepEqual(result.products, []);
  assert.deepEqual(result.contextUpdate.lastProductSkus, ["IRIS-WATER-001"]);
});

test("LINE commerce keeps a cart response when a search happens after the mutation", async () => {
  const responses = [
    toolCallResponse(
      "resp_add",
      "call_add",
      JSON.stringify({ sku: "IRIS-WATER-001", quantityCartons: 2 }),
      "add_to_cart",
    ),
    toolCallResponse(
      "resp_search",
      "call_search",
      JSON.stringify({
        query: "น้ำแร่",
        maxPriceThb: null,
        inStockOnly: true,
        limit: 5,
      }),
    ),
    finalResponse("resp_final", "เพิ่มน้ำแร่ 2 ลังแล้วครับ"),
  ];
  const llm = createLlm({
    model: "test-model",
    createResponse: async () => {
      const response = responses.shift();
      assert.ok(response);
      return response;
    },
  });

  const result = await llm.answerLineCommerceQuestion(
    "เอาน้ำแร่สองลัง",
    async (name) => {
      if (name === "search_products") {
        return { data: [databaseRow], error: null };
      }
      return {
        data: [
          {
            outcome: "ADDED",
            cart_id: "40000000-0000-4000-8000-000000000001",
            sku: "IRIS-WATER-001",
            product_name: "น้ำแร่ธรรมชาติ",
            item_quantity_cartons: 2,
            cart_quantity_cartons: 2,
            cart_total_thb: 360,
          },
        ],
        error: null,
      };
    },
    lineContext,
  );

  assert.equal(result.responseKind, "CART_SUMMARY");
  assert.deepEqual(result.products, []);
  assert.deepEqual(result.contextUpdate, {
    lastProductSkus: ["IRIS-WATER-001"],
    lastIntent: "CART_UPDATE",
    pendingAction: null,
  });
});

test("LINE commerce emits product cards only when product search is the final intent", async () => {
  const responses = [
    toolCallResponse(
      "resp_search",
      "call_search",
      JSON.stringify({
        query: "ชาเขียว",
        maxPriceThb: null,
        inStockOnly: true,
        limit: 5,
      }),
    ),
    finalResponse("resp_final", "พบชาเขียวมะลิ ราคา 420 บาทต่อลังครับ"),
  ];
  const llm = createLlm({
    model: "test-model",
    createResponse: async () => {
      const response = responses.shift();
      assert.ok(response);
      return response;
    },
  });

  const result = await llm.answerLineCommerceQuestion(
    "มีชาเขียวไหม",
    async () => ({ data: [databaseRow], error: null }),
    lineContext,
  );

  assert.equal(result.responseKind, "PRODUCT_CARDS");
  assert.deepEqual(result.products.map((product) => product.sku), ["IRIS-TEA-001"]);
  assert.deepEqual(result.contextUpdate, {
    lastProductSkus: ["IRIS-TEA-001"],
    lastIntent: "PRODUCT_SEARCH",
    pendingAction: null,
  });
});

test("LINE commerce can ask which recent product without executing a tool", async () => {
  let rpcCalls = 0;
  const llm = createLlm({
    model: "test-model",
    createResponse: async () =>
      finalResponse("resp_ambiguous", "ต้องการสินค้าใดครับ ระหว่างน้ำแร่กับชาเขียว"),
  });

  const result = await llm.answerLineCommerceQuestion(
    "เอาสองลัง",
    async () => {
      rpcCalls += 1;
      return { data: [], error: null };
    },
    {
      ...lineContext,
      conversation: {
        lastProductSkus: ["IRIS-WATER-001", "IRIS-TEA-001"],
        lastIntent: "PRODUCT_SEARCH",
        pendingAction: null,
      },
    },
  );

  assert.equal(rpcCalls, 0);
  assert.equal(result.responseKind, "TEXT");
  assert.deepEqual(result.products, []);
  assert.equal(result.contextUpdate.pendingAction, "AWAITING_PRODUCT");
});

test("LINE commerce blocks a model from guessing among multiple recent products", async () => {
  let rpcCalls = 0;
  const responses = [
    toolCallResponse(
      "resp_guessed_add",
      "call_guessed_add",
      JSON.stringify({ sku: "IRIS-WATER-001", quantityCartons: 2 }),
      "add_to_cart",
    ),
    finalResponse("resp_clarify", "ต้องการสินค้าใดครับ ระหว่างน้ำแร่กับชาเขียว"),
  ];
  const llm = createLlm({
    model: "test-model",
    createResponse: async () => {
      const response = responses.shift();
      assert.ok(response);
      return response;
    },
  });

  const result = await llm.answerLineCommerceQuestion(
    "เอาสองลัง",
    async () => {
      rpcCalls += 1;
      return { data: [], error: null };
    },
    {
      ...lineContext,
      conversation: {
        lastProductSkus: ["IRIS-WATER-001", "IRIS-TEA-001"],
        lastIntent: "PRODUCT_SEARCH",
        pendingAction: null,
      },
    },
  );

  assert.equal(rpcCalls, 0);
  assert.equal(result.responseKind, "TEXT");
  assert.deepEqual(result.products, []);
  assert.deepEqual(result.contextUpdate, {
    lastProductSkus: ["IRIS-WATER-001", "IRIS-TEA-001"],
    lastIntent: "CART_UPDATE",
    pendingAction: "AWAITING_PRODUCT",
  });
});

test("LINE commerce forces checkout after backend-confirmed user consent", async () => {
  const requests: OpenAI.Responses.ResponseCreateParamsNonStreaming[] = [];
  const responses = [
    toolCallResponse("resp_checkout", "call_checkout", "{}", "checkout_cart"),
    finalResponse("resp_final", "สร้างออเดอร์เรียบร้อยแล้วค่ะ"),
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

  const result = await llm.answerLineCommerceQuestion(
    "ยืนยันชำระเงิน",
    async (name, args) => {
      assert.equal(name, "checkout_line_cart_once");
      assert.equal(args.p_confirmed, true);
      return {
        data: [
          {
            outcome: "CREATED",
            order_id: "50000000-0000-4000-8000-000000000001",
            order_number: "ORD-20261211-00000001",
            order_total_thb: 360,
            order_placed_at: "2026-12-11T12:00:00.000Z",
            payment_method: "cod",
          },
        ],
        error: null,
      };
    },
    {
      ...lineContext,
      checkoutConfirmed: true,
      conversation: {
        ...lineContext.conversation,
        pendingAction: "AWAITING_CHECKOUT_CONFIRMATION",
      },
    },
  );

  assert.deepEqual(requests[0]?.tool_choice, {
    type: "function",
    name: "checkout_cart",
  });
  assert.equal(requests[1]?.tool_choice, "auto");
  assert.deepEqual(result.createdOrder, {
    orderId: "50000000-0000-4000-8000-000000000001",
    orderNumber: "ORD-20261211-00000001",
    totalThb: 360,
    placedAt: "2026-12-11T12:00:00.000Z",
    paymentMethod: "cod",
  });
  assert.equal(result.contextUpdate.pendingAction, null);
});
