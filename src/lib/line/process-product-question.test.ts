import assert from "node:assert/strict";
import test from "node:test";
import { AIProviderError } from "../product-qa/answer-product-question.ts";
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

function dependencies(
  overrides: Partial<LineProcessingDependencies> = {},
): LineProcessingDependencies {
  return {
    rateLimiter: { consume: () => true },
    rpc: async () => ({ data: [], error: null }),
    answer: async () => ({
      answer: "ชาเขียวราคา 420 บาทต่อลัง",
      products: [],
      responseId: "resp_test",
      model: "test-model",
      toolCalls: 1,
    }),
    reply: async () => undefined,
    complete: async () => undefined,
    fail: async () => undefined,
    ...overrides,
  };
}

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
      }),
      reply: async (token, text) => {
        replies.push({ token, text });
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
      reply: async (_token, text) => {
        replyText = text;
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
      reply: async (_token, text) => {
        replyText = text;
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
