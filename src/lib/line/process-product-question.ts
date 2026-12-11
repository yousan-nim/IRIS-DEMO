import {
  AIProviderError,
  type LineCommerceAnswer,
  type LineCommerceContext,
} from "../../app/api/llm/factory.ts";
import { CommerceToolError } from "../../app/api/llm/tools/commerce.ts";
import {
  ProductSearchError,
  type Product,
} from "../../app/api/llm/tools/search-products.ts";
import type { RateLimiter } from "../product-qa/rate-limit.ts";
import type { RpcInvoker } from "../supabase/rpc.ts";
import {
  parseAddToCartCommand,
  type AddLineCartItemInput,
  type LineCartResult,
} from "./cart.ts";
import type { LineProductQuestionEvent } from "./contracts.ts";
import type { ProductReply } from "./client.ts";
import { isExplicitCheckoutConfirmation } from "./checkout-confirmation.ts";
import {
  LineConversationContextError,
  type LineConversationContext,
  type LineConversationIdentity,
} from "./conversation-context.ts";

const RATE_LIMITED_TEXT =
  "คุณส่งคำถามบ่อยเกินไป กรุณารอประมาณหนึ่งนาทีแล้วลองใหม่อีกครั้งครับ";
const FALLBACK_TEXT =
  "ขออภัยครับ ขณะนี้ไม่สามารถตอบคำถามได้ กรุณาลองใหม่อีกครั้งในภายหลัง";
const CART_FALLBACK_TEXT =
  "ขออภัยครับ ขณะนี้ไม่สามารถเพิ่มสินค้าลงตะกร้าได้ กรุณาลองใหม่อีกครั้งในภายหลัง";
const PRODUCT_UNAVAILABLE_TEXT =
  "ขออภัยครับ ไม่พบสินค้านี้หรือสินค้าปิดขายแล้ว";

type Answer = (
  question: string,
  rpc: RpcInvoker,
  context: LineCommerceContext,
) => Promise<LineCommerceAnswer>;
type AddToCart = (input: AddLineCartItemInput) => Promise<LineCartResult>;
type CreateQuotationUrl = (identity: {
  orderId: string;
  lineUserId: string;
}) => string;

export type LineProcessingResult = {
  answerText: string;
  responseId: string | null;
  model: string | null;
  toolCalls: number | null;
  errorCode: string | null;
};

type LineBuildResult = LineProcessingResult & {
  products: Product[];
  contextUpdate: LineConversationContext | null;
};

export type LineProcessingDependencies = {
  rateLimiter: RateLimiter;
  rpc: RpcInvoker;
  addToCart: AddToCart;
  answer: Answer;
  createQuotationUrl: CreateQuotationUrl;
  loadContext: (
    identity: LineConversationIdentity,
  ) => Promise<LineConversationContext>;
  saveContext: (
    identity: LineConversationIdentity,
    context: LineConversationContext,
  ) => Promise<void>;
  reply: (replyToken: string, reply: ProductReply) => Promise<void>;
  complete: (
    webhookEventId: string,
    result: LineProcessingResult,
  ) => Promise<void>;
  fail: (webhookEventId: string, errorCode: string) => Promise<void>;
};

function toLineText(value: string): string {
  if (value.length <= 5_000) {
    return value;
  }

  let truncated = value.slice(0, 4_999);
  const finalCodeUnit = truncated.charCodeAt(truncated.length - 1);
  if (finalCodeUnit >= 0xd800 && finalCodeUnit <= 0xdbff) {
    truncated = truncated.slice(0, -1);
  }
  return `${truncated}…`;
}

function providerErrorCode(error: unknown): string {
  if (error instanceof AIProviderError) {
    return "AI_PROVIDER_ERROR";
  }
  if (error instanceof ProductSearchError) {
    return "PRODUCT_SEARCH_FAILED";
  }
  if (error instanceof CommerceToolError) {
    return "COMMERCE_TOOL_FAILED";
  }
  if (error instanceof LineConversationContextError) {
    return "CONTEXT_FAILED";
  }
  return "INTERNAL_ERROR";
}

function cartResultToProcessingResult(
  result: LineCartResult,
): LineBuildResult {
  if (result.outcome === "PRODUCT_UNAVAILABLE") {
    return {
      answerText: PRODUCT_UNAVAILABLE_TEXT,
      responseId: null,
      model: null,
      toolCalls: null,
      errorCode: "PRODUCT_UNAVAILABLE",
      products: [],
      contextUpdate: null,
    };
  }

  if (result.outcome === "INSUFFICIENT_STOCK") {
    return {
      answerText: `ขออภัยครับ ${result.productName} มีสต็อกไม่เพียงพอสำหรับจำนวนในตะกร้า`,
      responseId: null,
      model: null,
      toolCalls: null,
      errorCode: "INSUFFICIENT_STOCK",
      products: [],
      contextUpdate: null,
    };
  }

  const total = new Intl.NumberFormat("th-TH", {
    maximumFractionDigits: 2,
  }).format(result.cartTotalThb);
  return {
    answerText: toLineText(
      `เพิ่ม${result.productName} 1 ลังลงตะกร้าแล้วครับ\n` +
        `สินค้าในตะกร้า: ${result.itemQuantityCartons} ลัง\n` +
        `รวมทั้งตะกร้า: ${result.cartQuantityCartons} ลัง\n` +
        `ยอดรวมปัจจุบัน: ${total} บาท`,
    ),
    responseId: null,
    model: null,
    toolCalls: null,
    errorCode: null,
    products: [],
    contextUpdate: {
      lastProductSkus: [result.sku],
      lastIntent: "CART_UPDATE",
      pendingAction: null,
    },
  };
}

function orderConfirmationText(
  order: NonNullable<LineCommerceAnswer["createdOrder"]>,
  quotationUrl: string,
): string {
  const total = new Intl.NumberFormat("th-TH", {
    maximumFractionDigits: 2,
  }).format(order.totalThb);
  return (
    `สร้างออเดอร์ ${order.orderNumber} เรียบร้อยแล้วค่ะ\n` +
    `ยอดรวม ${total} บาท\n` +
    "วิธีชำระเงิน: เก็บเงินปลายทาง\n\n" +
    "ดาวน์โหลดใบเสนอราคา PDF (ลิงก์มีอายุ 1 ชั่วโมง):\n" +
    quotationUrl
  );
}

async function buildResult(
  event: LineProductQuestionEvent,
  dependencies: LineProcessingDependencies,
): Promise<LineBuildResult> {
  if (!dependencies.rateLimiter.consume(event.lineUserId)) {
    return {
      answerText: RATE_LIMITED_TEXT,
      responseId: null,
      model: null,
      toolCalls: null,
      errorCode: "RATE_LIMITED",
      products: [],
      contextUpdate: null,
    };
  }

  const cartCommand = parseAddToCartCommand(event.question);
  if (cartCommand) {
    try {
      const result = await dependencies.addToCart({
        webhookEventId: event.webhookEventId,
        lineUserId: event.lineUserId,
        ...cartCommand,
      });
      return cartResultToProcessingResult(result);
    } catch {
      return {
        answerText: CART_FALLBACK_TEXT,
        responseId: null,
        model: null,
        toolCalls: null,
        errorCode: "CART_UPDATE_FAILED",
        products: [],
        contextUpdate: null,
      };
    }
  }

  try {
    const identity = {
      webhookEventId: event.webhookEventId,
      lineUserId: event.lineUserId,
    };
    const conversation = await dependencies.loadContext(identity);
    const answer = await dependencies.answer(event.question, dependencies.rpc, {
      ...identity,
      checkoutConfirmed: isExplicitCheckoutConfirmation(
        event.question,
        conversation.pendingAction,
      ),
      conversation,
    });
    const answerText = answer.createdOrder
      ? orderConfirmationText(
          answer.createdOrder,
          dependencies.createQuotationUrl({
            orderId: answer.createdOrder.orderId,
            lineUserId: event.lineUserId,
          }),
        )
      : answer.answer;
    return {
      answerText: toLineText(answerText),
      responseId: answer.responseId,
      model: answer.model,
      toolCalls: answer.toolCalls,
      errorCode: null,
      products:
        answer.responseKind === "PRODUCT_CARDS" ? answer.products : [],
      contextUpdate: answer.contextUpdate,
    };
  } catch (error) {
    return {
      answerText: FALLBACK_TEXT,
      responseId: null,
      model: null,
      toolCalls: null,
      errorCode: providerErrorCode(error),
      products: [],
      contextUpdate: null,
    };
  }
}

async function recordFailure(
  event: LineProductQuestionEvent,
  errorCode: string,
  dependencies: LineProcessingDependencies,
): Promise<void> {
  try {
    await dependencies.fail(event.webhookEventId, errorCode);
  } catch {
    // The webhook response has already completed; avoid leaking provider details.
  }
}

export async function processLineProductQuestion(
  event: LineProductQuestionEvent,
  dependencies: LineProcessingDependencies,
): Promise<void> {
  const buildResultValue = await buildResult(event, dependencies);
  const { products, contextUpdate, ...result } = buildResultValue;

  try {
    await dependencies.reply(event.replyToken, {
      text: result.answerText,
      products,
    });
  } catch {
    await recordFailure(event, "LINE_REPLY_FAILED", dependencies);
    return;
  }

  if (contextUpdate) {
    try {
      await dependencies.saveContext(
        {
          webhookEventId: event.webhookEventId,
          lineUserId: event.lineUserId,
        },
        contextUpdate,
      );
    } catch {
      await recordFailure(event, "PERSISTENCE_FAILED", dependencies);
      return;
    }
  }

  try {
    await dependencies.complete(event.webhookEventId, result);
  } catch {
    await recordFailure(event, "PERSISTENCE_FAILED", dependencies);
  }
}
