import assert from "node:assert/strict";
import test from "node:test";
import { AIProviderError } from "../../app/api/llm/factory.ts";
import type { LineProductQuestionEvent } from "./contracts.ts";
import {
  processLineProductQuestion,
  type LineProcessingDependencies,
  type LineProcessingResult,
} from "./process-product-question.ts";

const event: LineProductQuestionEvent = {
  webhookEventId: "01LINEPRODUCTQATEST00000001",
  destination: "U11111111111111111111111111111111",
  lineUserId: "U22222222222222222222222222222222",
  lineMessageId: "line-message-1",
  replyToken: "reply-token-1",
  question: "ชาเขียวราคาเท่าไร",
  eventOccurredAt: "2026-12-08T00:00:00.000Z",
  isRedelivery: false,
};

const emptyConversation = {
  lastProductSkus: [],
  lastIntent: "NONE" as const,
  pendingAction: null,
};

function dependencies(
  overrides: Partial<LineProcessingDependencies> = {},
): LineProcessingDependencies {
  return {
    rateLimiter: { consume: () => true },
    rpc: async () => ({ data: [], error: null }),
    addToCart: async () => ({
      outcome: "ADDED",
      cartId: "40000000-0000-4000-8000-000000000001",
      sku: "IRIS-WATER-001",
      productName: "น้ำแร่ธรรมชาติ",
      itemQuantityCartons: 1,
      cartQuantityCartons: 1,
      cartTotalThb: 180,
    }),
    createQuotationUrl: ({ orderId }) =>
      `https://iris.example/api/v1/quotations/${orderId}?token=signed`,
    answer: async () => ({
      answer: "ชาเขียวราคา 420 บาทต่อลัง",
      products: [],
      responseId: "resp_test",
      model: "test-model",
      toolCalls: 1,
      responseKind: "TEXT",
      contextUpdate: emptyConversation,
    }),
    loadContext: async () => emptyConversation,
    saveContext: async () => undefined,
    reply: async () => undefined,
    complete: async () => undefined,
    fail: async () => undefined,
    ...overrides,
  };
}

test("worker adds an exact cart command without calling the LLM", async () => {
  const cartEvent = {
    ...event,
    question: "ใส่ตะกร้า IRIS-WATER-001",
  };
  const cartInputs: Array<{
    lineUserId: string;
    webhookEventId: string;
    sku: string;
    quantityCartons: number;
  }> = [];
  let answerCalls = 0;
  let replyText = "";
  let completed: LineProcessingResult | undefined;

  await processLineProductQuestion(
    cartEvent,
    dependencies({
      addToCart: async (input) => {
        cartInputs.push(input);
        return {
          outcome: "ADDED",
          cartId: "40000000-0000-4000-8000-000000000001",
          sku: "IRIS-WATER-001",
          productName: "น้ำแร่ธรรมชาติ",
          itemQuantityCartons: 2,
          cartQuantityCartons: 3,
          cartTotalThb: 600,
        };
      },
      answer: async () => {
        answerCalls += 1;
        throw new Error("LLM must not run for a cart command");
      },
      reply: async (_token, reply) => {
        replyText = reply.text;
      },
      complete: async (_eventId, result) => {
        completed = result;
      },
    }),
  );

  assert.deepEqual(cartInputs, [
    {
      lineUserId: event.lineUserId,
      webhookEventId: event.webhookEventId,
      sku: "IRIS-WATER-001",
      quantityCartons: 1,
    },
  ]);
  assert.equal(answerCalls, 0);
  assert.equal(
    replyText,
    "เพิ่มน้ำแร่ธรรมชาติ 1 ลังลงตะกร้าแล้วครับ\n" +
      "สินค้าในตะกร้า: 2 ลัง\n" +
      "รวมทั้งตะกร้า: 3 ลัง\n" +
      "ยอดรวมปัจจุบัน: 600 บาท",
  );
  assert.deepEqual(completed, {
    answerText: replyText,
    responseId: null,
    model: null,
    toolCalls: null,
    errorCode: null,
  });
});

test("worker returns business messages when a cart product cannot be added", async () => {
  const cartEvent = {
    ...event,
    question: "ใส่ตะกร้า IRIS-JUICE-001",
  };
  const replies: string[] = [];
  const errorCodes: Array<string | null> = [];

  for (const result of [
    {
      outcome: "PRODUCT_UNAVAILABLE" as const,
      sku: "IRIS-JUICE-001",
    },
    {
      outcome: "INSUFFICIENT_STOCK" as const,
      sku: "IRIS-JUICE-001",
      productName: "น้ำส้ม",
    },
  ]) {
    await processLineProductQuestion(
      cartEvent,
      dependencies({
        addToCart: async () => result,
        reply: async (_token, reply) => {
          replies.push(reply.text);
        },
        complete: async (_eventId, processingResult) => {
          errorCodes.push(processingResult.errorCode);
        },
      }),
    );
  }

  assert.match(replies[0] ?? "", /ไม่พบสินค้านี้หรือสินค้าปิดขาย/);
  assert.match(replies[1] ?? "", /น้ำส้ม.*สต็อกไม่เพียงพอ/);
  assert.deepEqual(errorCodes, [
    "PRODUCT_UNAVAILABLE",
    "INSUFFICIENT_STOCK",
  ]);
});

test("worker does not fall through to the LLM when a cart update fails", async () => {
  const cartEvent = {
    ...event,
    question: "ใส่ตะกร้า IRIS-WATER-001",
  };
  let answerCalls = 0;
  let replyText = "";
  let errorCode: string | null | undefined;

  await processLineProductQuestion(
    cartEvent,
    dependencies({
      addToCart: async () => {
        throw new Error("private database detail");
      },
      answer: async () => {
        answerCalls += 1;
        throw new Error("LLM must not run after a cart failure");
      },
      reply: async (_token, reply) => {
        replyText = reply.text;
      },
      complete: async (_eventId, result) => {
        errorCode = result.errorCode;
      },
    }),
  );

  assert.equal(answerCalls, 0);
  assert.match(replyText, /ไม่สามารถเพิ่มสินค้าลงตะกร้า/);
  assert.equal(errorCode, "CART_UPDATE_FAILED");
});

test("worker replies with a bounded LLM answer and completes the event", async () => {
  const replies: Array<{ token: string; text: string }> = [];
  const completions: LineProcessingResult[] = [];
  const longAnswer = "ก".repeat(5_001);

  await processLineProductQuestion(
    event,
    dependencies({
      answer: async () => ({
        answer: longAnswer,
        products: [],
        responseId: "resp_long",
        model: "test-model",
        toolCalls: 2,
        responseKind: "TEXT",
        contextUpdate: emptyConversation,
      }),
      reply: async (token, reply) => {
        replies.push({ token, text: reply.text });
      },
      complete: async (_eventId, result) => {
        completions.push(result);
      },
    }),
  );

  assert.equal(replies.length, 1);
  assert.equal(replies[0]?.token, "reply-token-1");
  assert.equal(replies[0]?.text.length, 5_000);
  assert.ok(replies[0]?.text.endsWith("…"));
  assert.deepEqual(completions, [
    {
      answerText: replies[0]?.text,
      responseId: "resp_long",
      model: "test-model",
      toolCalls: 2,
      errorCode: null,
    },
  ]);
});

test("worker forwards grounded products to the LINE reply only", async () => {
  const replies: Array<{
    text: string;
    productSkus: string[];
  }> = [];
  let completed: LineProcessingResult | undefined;

  await processLineProductQuestion(
    event,
    dependencies({
      answer: async () => ({
        answer: "พบน้ำแร่ราคา 180 บาทต่อลัง",
        products: [
          {
            id: 1,
            sku: "IRIS-WATER-001",
            name: "น้ำแร่ธรรมชาติ",
            brand: "IRIS Pure",
            category: "น้ำดื่ม",
            description: null,
            packageSize: "600 มล. ต่อขวด",
            unitsPerCarton: 24,
            ingredients: null,
            allergenInformation: null,
            storageInstructions: null,
            countryOfOrigin: "ประเทศไทย",
            pricePerCarton: 180,
            stockCartons: 120,
            stockCheckedAt: "2026-12-10T00:00:00.000Z",
            imagePath: "products/iris-water-001.jpg",
            isActive: true,
          },
        ],
        responseId: "resp_flex",
        model: "test-model",
        toolCalls: 1,
        responseKind: "PRODUCT_CARDS",
        contextUpdate: {
          lastProductSkus: ["IRIS-WATER-001"],
          lastIntent: "PRODUCT_SEARCH",
          pendingAction: null,
        },
      }),
      reply: async (_token, reply) => {
        replies.push({
          text: reply.text,
          productSkus: reply.products.map((product) => product.sku),
        });
      },
      complete: async (_eventId, result) => {
        completed = result;
      },
    }),
  );

  assert.deepEqual(replies, [
    {
      text: "พบน้ำแร่ราคา 180 บาทต่อลัง",
      productSkus: ["IRIS-WATER-001"],
    },
  ]);
  assert.deepEqual(completed, {
    answerText: "พบน้ำแร่ราคา 180 บาทต่อลัง",
    responseId: "resp_flex",
    model: "test-model",
    toolCalls: 1,
    errorCode: null,
  });
});

test("worker answers a rate-limited user without calling the LLM", async () => {
  let answerCalls = 0;
  let completed: LineProcessingResult | undefined;
  let replyText = "";

  await processLineProductQuestion(
    event,
    dependencies({
      rateLimiter: { consume: () => false },
      answer: async () => {
        answerCalls += 1;
        throw new Error("must not run");
      },
      reply: async (_token, reply) => {
        replyText = reply.text;
      },
      complete: async (_eventId, result) => {
        completed = result;
      },
    }),
  );

  assert.equal(answerCalls, 0);
  assert.match(replyText, /ส่งคำถามบ่อยเกินไป/);
  assert.equal(completed?.errorCode, "RATE_LIMITED");
});

test("worker sends a generic fallback and completes an AI failure", async () => {
  let replyText = "";
  let completed: LineProcessingResult | undefined;
  let failed = false;

  await processLineProductQuestion(
    event,
    dependencies({
      answer: async () => {
        throw new AIProviderError();
      },
      reply: async (_token, reply) => {
        replyText = reply.text;
      },
      complete: async (_eventId, result) => {
        completed = result;
      },
      fail: async () => {
        failed = true;
      },
    }),
  );

  assert.match(replyText, /ไม่สามารถตอบคำถามได้/);
  assert.equal(completed?.errorCode, "AI_PROVIDER_ERROR");
  assert.equal(failed, false);
});

test("worker marks the event failed when LINE cannot receive the reply", async () => {
  const failures: string[] = [];

  await processLineProductQuestion(
    event,
    dependencies({
      reply: async () => {
        throw new Error("private LINE provider detail");
      },
      fail: async (_eventId, errorCode) => {
        failures.push(errorCode);
      },
    }),
  );

  assert.deepEqual(failures, ["LINE_REPLY_FAILED"]);
});

test("worker passes verified context to spoken-language commerce and suppresses its product cards", async () => {
  const spokenEvent = { ...event, question: "เอาสองลัง" };
  const loadedContext = {
    lastProductSkus: ["IRIS-WATER-001"],
    lastIntent: "PRODUCT_SEARCH" as const,
    pendingAction: null,
  };
  const updatedContext = {
    lastProductSkus: ["IRIS-WATER-001"],
    lastIntent: "CART_UPDATE" as const,
    pendingAction: null,
  };
  let answerContext: unknown;
  let replyProductCount = -1;
  let savedContext: unknown;

  await processLineProductQuestion(
    spokenEvent,
    dependencies({
      loadContext: async () => loadedContext,
      answer: async (_question, _rpc, context) => {
        answerContext = context;
        return {
          answer: "เพิ่มน้ำแร่ 2 ลังแล้ว ยอดรวม 360 บาทครับ",
          products: [
            {
              id: 1,
              sku: "IRIS-WATER-001",
              name: "น้ำแร่ธรรมชาติ",
              brand: "IRIS Pure",
              category: "น้ำดื่ม",
              description: null,
              packageSize: null,
              unitsPerCarton: 24,
              ingredients: null,
              allergenInformation: null,
              storageInstructions: null,
              countryOfOrigin: "ประเทศไทย",
              pricePerCarton: 180,
              stockCartons: 120,
              stockCheckedAt: "2026-12-10T00:00:00.000Z",
              imagePath: null,
              isActive: true,
            },
          ],
          responseId: "resp_cart",
          model: "test-model",
          toolCalls: 1,
          responseKind: "CART_SUMMARY",
          contextUpdate: updatedContext,
        };
      },
      reply: async (_token, reply) => {
        replyProductCount = reply.products.length;
      },
      saveContext: async (_identity, context) => {
        savedContext = context;
      },
    }),
  );

  assert.deepEqual(answerContext, {
    webhookEventId: spokenEvent.webhookEventId,
    lineUserId: spokenEvent.lineUserId,
    checkoutConfirmed: false,
    conversation: loadedContext,
  });
  assert.equal(replyProductCount, 0);
  assert.deepEqual(savedContext, updatedContext);
});

test("worker derives checkout confirmation from the current message", async () => {
  let checkoutConfirmed: boolean | undefined;

  await processLineProductQuestion(
    { ...event, question: "ยืนยันคำสั่งซื้อ" },
    dependencies({
      answer: async (_question, _rpc, context) => {
        checkoutConfirmed = context.checkoutConfirmed;
        return {
          answer: "สร้างออเดอร์เรียบร้อยครับ",
          products: [],
          responseId: "resp_checkout",
          model: "test-model",
          toolCalls: 1,
          responseKind: "ORDER_CONFIRMATION",
          contextUpdate: {
            ...emptyConversation,
            lastIntent: "CHECKOUT",
          },
        };
      },
    }),
  );

  assert.equal(checkoutConfirmed, true);
});

test("worker replaces model prose with an order-grounded quotation reply", async () => {
  const checkoutEvent = { ...event, question: "ยืนยันชำระเงิน" };
  const pendingCheckout = {
    ...emptyConversation,
    lastIntent: "CHECKOUT" as const,
    pendingAction: "AWAITING_CHECKOUT_CONFIRMATION" as const,
  };
  let replyText = "";
  const quotationIdentities: unknown[] = [];

  await processLineProductQuestion(
    checkoutEvent,
    dependencies({
      loadContext: async () => pendingCheckout,
      answer: async () => ({
        answer: "พิมพ์ยืนยันอีกครั้งครับ",
        products: [],
        responseId: "resp_checkout_created",
        model: "test-model",
        toolCalls: 1,
        responseKind: "ORDER_CONFIRMATION",
        createdOrder: {
          orderId: "50000000-0000-4000-8000-000000000001",
          orderNumber: "ORD-20261211-00000001",
          totalThb: 360,
          placedAt: "2026-12-11T12:00:00.000Z",
          paymentMethod: "cod",
        },
        contextUpdate: {
          ...pendingCheckout,
          pendingAction: null,
        },
      }),
      createQuotationUrl: (identity) => {
        quotationIdentities.push(identity);
        return "https://iris.example/api/v1/quotations/order-id?token=signed";
      },
      reply: async (_token, reply) => {
        replyText = reply.text;
      },
    }),
  );

  assert.deepEqual(quotationIdentities, [
    {
      orderId: "50000000-0000-4000-8000-000000000001",
      lineUserId: checkoutEvent.lineUserId,
    },
  ]);
  assert.equal(
    replyText,
    "สร้างออเดอร์ ORD-20261211-00000001 เรียบร้อยแล้วค่ะ\n" +
      "ยอดรวม 360 บาท\n" +
      "วิธีชำระเงิน: เก็บเงินปลายทาง\n\n" +
      "ดาวน์โหลดใบเสนอราคา PDF (ลิงก์มีอายุ 1 ชั่วโมง):\n" +
      "https://iris.example/api/v1/quotations/order-id?token=signed",
  );
  assert.doesNotMatch(replyText, /ยืนยันอีกครั้ง/);
});
