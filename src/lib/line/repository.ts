import type { LineProductQuestionEvent } from "./contracts.ts";
import type { LineProcessingResult } from "./process-product-question.ts";

type DatabaseResult = {
  error: unknown;
};

type RpcResult = DatabaseResult & {
  data: unknown;
};

export type LineUpdateFilter = PromiseLike<DatabaseResult> & {
  eq(column: string, value: unknown): LineUpdateFilter;
};

export type LineDatabaseClient = {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<RpcResult>;
  from(table: string): {
    update(values: Record<string, unknown>): LineUpdateFilter;
  };
};

export class LineRepositoryError extends Error {
  constructor() {
    super("LINE event persistence failed.");
    this.name = "LineRepositoryError";
  }
}

type RepositoryOptions = {
  now?: () => string;
};

async function updateProcessingEvent(
  client: LineDatabaseClient,
  webhookEventId: string,
  values: Record<string, unknown>,
): Promise<void> {
  let result: DatabaseResult;
  try {
    result = await client
      .from("line_product_question_events")
      .update(values)
      .eq("webhook_event_id", webhookEventId)
      .eq("status", "processing");
  } catch {
    throw new LineRepositoryError();
  }

  if (result.error) {
    throw new LineRepositoryError();
  }
}

export function createLineEventRepository(
  client: LineDatabaseClient,
  options: RepositoryOptions = {},
) {
  const now = options.now ?? (() => new Date().toISOString());

  return {
    async claim(event: LineProductQuestionEvent): Promise<boolean> {
      let result: RpcResult;
      try {
        result = await client.rpc("claim_line_product_question", {
          p_webhook_event_id: event.webhookEventId,
          p_destination: event.destination,
          p_line_user_id: event.lineUserId,
          p_line_message_id: event.lineMessageId,
          p_message_text: event.question,
          p_event_occurred_at: event.eventOccurredAt,
          p_is_redelivery: event.isRedelivery,
        });
      } catch {
        throw new LineRepositoryError();
      }

      if (result.error || typeof result.data !== "boolean") {
        throw new LineRepositoryError();
      }
      return result.data;
    },

    async complete(
      webhookEventId: string,
      result: LineProcessingResult,
    ): Promise<void> {
      await updateProcessingEvent(client, webhookEventId, {
        status: "completed",
        answer_text: result.answerText,
        llm_response_id: result.responseId,
        model: result.model,
        tool_calls: result.toolCalls,
        error_code: result.errorCode,
        processed_at: now(),
      });
    },

    async fail(webhookEventId: string, errorCode: string): Promise<void> {
      await updateProcessingEvent(client, webhookEventId, {
        status: "failed",
        error_code: errorCode,
        processed_at: now(),
      });
    },
  };
}
