import {
  AIProviderError,
  type ProductQuestionAnswer,
} from "../product-qa/answer-product-question.ts";
import type { RateLimiter } from "../product-qa/rate-limit.ts";
import {
  ProductSearchError,
  type RpcInvoker,
} from "../product-qa/search-products.ts";
import type { LineProductQuestionEvent } from "./contracts.ts";

const RATE_LIMITED_TEXT =
  "คุณส่งคำถามบ่อยเกินไป กรุณารอประมาณหนึ่งนาทีแล้วลองใหม่อีกครั้งครับ";
const FALLBACK_TEXT =
  "ขออภัยครับ ขณะนี้ไม่สามารถตอบคำถามได้ กรุณาลองใหม่อีกครั้งในภายหลัง";

type Answer = (
  question: string,
  rpc: RpcInvoker,
) => Promise<ProductQuestionAnswer>;

export type LineProcessingResult = {
  answerText: string;
  responseId: string | null;
  model: string | null;
  toolCalls: number | null;
  errorCode: string | null;
};

export type LineProcessingDependencies = {
  rateLimiter: RateLimiter;
  rpc: RpcInvoker;
  answer: Answer;
  reply: (replyToken: string, text: string) => Promise<void>;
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
  return "INTERNAL_ERROR";
}

async function buildResult(
  event: LineProductQuestionEvent,
  dependencies: LineProcessingDependencies,
): Promise<LineProcessingResult> {
  if (!dependencies.rateLimiter.consume(event.lineUserId)) {
    return {
      answerText: RATE_LIMITED_TEXT,
      responseId: null,
      model: null,
      toolCalls: null,
      errorCode: "RATE_LIMITED",
    };
  }

  try {
    const answer = await dependencies.answer(event.question, dependencies.rpc);
    return {
      answerText: toLineText(answer.answer),
      responseId: answer.responseId,
      model: answer.model,
      toolCalls: answer.toolCalls,
      errorCode: null,
    };
  } catch (error) {
    return {
      answerText: FALLBACK_TEXT,
      responseId: null,
      model: null,
      toolCalls: null,
      errorCode: providerErrorCode(error),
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
  const result = await buildResult(event, dependencies);

  try {
    await dependencies.reply(event.replyToken, result.answerText);
  } catch {
    await recordFailure(event, "LINE_REPLY_FAILED", dependencies);
    return;
  }

  try {
    await dependencies.complete(event.webhookEventId, result);
  } catch {
    await recordFailure(event, "PERSISTENCE_FAILED", dependencies);
  }
}
