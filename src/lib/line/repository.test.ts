import assert from "node:assert/strict";
import test from "node:test";
import type { LineProductQuestionEvent } from "./contracts.ts";
import {
  createLineEventRepository,
  LineRepositoryError,
  type LineDatabaseClient,
} from "./repository.ts";

const event: LineProductQuestionEvent = {
  webhookEventId: "01LINEPRODUCTQATEST00000001",
  destination: "U11111111111111111111111111111111",
  lineUserId: "U22222222222222222222222222222222",
  lineMessageId: "line-message-1",
  replyToken: "reply-token-1",
  question: "ชาเขียวราคาเท่าไร",
  eventOccurredAt: "2026-12-08T00:00:00.000Z",
  isRedelivery: true,
};

test("repository maps LINE events to the atomic claim RPC", async () => {
  let rpcName = "";
  let rpcArguments: Record<string, unknown> = {};
  const client = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcName = name;
      rpcArguments = args;
      return { data: true, error: null };
    },
    from: () => {
      throw new Error("not used");
    },
  } as LineDatabaseClient;

  const repository = createLineEventRepository(client);
  assert.equal(await repository.claim(event), true);
  assert.equal(rpcName, "claim_line_product_question");
  assert.deepEqual(rpcArguments, {
    p_webhook_event_id: event.webhookEventId,
    p_destination: event.destination,
    p_line_user_id: event.lineUserId,
    p_line_message_id: event.lineMessageId,
    p_message_text: event.question,
    p_event_occurred_at: event.eventOccurredAt,
    p_is_redelivery: true,
  });
});

test("repository stores completed and failed processing outcomes", async () => {
  const updates: Array<{
    table: string;
    values: Record<string, unknown>;
    filters: Array<[string, unknown]>;
  }> = [];

  const client = {
    rpc: async () => ({ data: [], error: null }),
    from: (table: string) => ({
      update(values: Record<string, unknown>) {
        const captured = { table, values, filters: [] as Array<[string, unknown]> };
        updates.push(captured);
        const result = {
          eq(column: string, value: unknown) {
            captured.filters.push([column, value]);
            return result;
          },
          then(resolve: (value: { error: null }) => unknown) {
            return Promise.resolve({ error: null }).then(resolve);
          },
        };
        return result;
      },
    }),
  } as LineDatabaseClient;

  const repository = createLineEventRepository(client, {
    now: () => "2026-12-08T01:00:00.000Z",
  });
  await repository.complete(event.webhookEventId, {
    answerText: "ชาเขียวราคา 420 บาทต่อลัง",
    responseId: "resp_test",
    model: "test-model",
    toolCalls: 1,
    errorCode: null,
  });
  await repository.fail(event.webhookEventId, "LINE_REPLY_FAILED");

  assert.deepEqual(updates, [
    {
      table: "line_product_question_events",
      values: {
        status: "completed",
        answer_text: "ชาเขียวราคา 420 บาทต่อลัง",
        llm_response_id: "resp_test",
        model: "test-model",
        tool_calls: 1,
        error_code: null,
        processed_at: "2026-12-08T01:00:00.000Z",
      },
      filters: [
        ["webhook_event_id", event.webhookEventId],
        ["status", "processing"],
      ],
    },
    {
      table: "line_product_question_events",
      values: {
        status: "failed",
        error_code: "LINE_REPLY_FAILED",
        processed_at: "2026-12-08T01:00:00.000Z",
      },
      filters: [
        ["webhook_event_id", event.webhookEventId],
        ["status", "processing"],
      ],
    },
  ]);
});

test("repository hides database errors and malformed claim results", async () => {
  const failureClient = {
    rpc: async () => ({ data: null, error: { message: "private detail" } }),
    from: () => {
      throw new Error("not used");
    },
  } as LineDatabaseClient;

  await assert.rejects(
    createLineEventRepository(failureClient).claim(event),
    LineRepositoryError,
  );

  const malformedClient = {
    rpc: async () => ({ data: "true", error: null }),
    from: () => {
      throw new Error("not used");
    },
  } as LineDatabaseClient;

  await assert.rejects(
    createLineEventRepository(malformedClient).claim(event),
    LineRepositoryError,
  );
});
