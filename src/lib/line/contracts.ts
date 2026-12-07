const LINE_USER_ID_PATTERN = /^U[0-9a-f]{32}$/;

export class LineWebhookContractError extends Error {
  constructor() {
    super("Invalid LINE webhook payload.");
    this.name = "LineWebhookContractError";
  }
}

export type LineProductQuestionEvent = {
  webhookEventId: string;
  destination: string;
  lineUserId: string;
  lineMessageId: string;
  replyToken: string;
  question: string;
  eventOccurredAt: string;
  isRedelivery: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundedString(value: unknown, maximum: number): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= maximum;
}

function parseSupportedTextEvent(
  value: Record<string, unknown>,
  destination: string,
): LineProductQuestionEvent | null {
  if (value.type !== "message") {
    return null;
  }

  const source = value.source;
  const message = value.message;
  if (!isRecord(source) || source.type !== "user") {
    return null;
  }
  if (!isRecord(message) || message.type !== "text") {
    return null;
  }

  const question = typeof message.text === "string" ? message.text.trim() : "";
  const timestamp = value.timestamp;
  const eventDate =
    typeof timestamp === "number" && Number.isSafeInteger(timestamp) && timestamp >= 0
      ? new Date(timestamp)
      : null;

  if (
    !boundedString(value.webhookEventId, 64) ||
    !boundedString(value.replyToken, 255) ||
    !boundedString(source.userId, 33) ||
    !LINE_USER_ID_PATTERN.test(source.userId) ||
    !boundedString(message.id, 100) ||
    question.length < 1 ||
    question.length > 1_000 ||
    !eventDate ||
    Number.isNaN(eventDate.getTime()) ||
    !isRecord(value.deliveryContext) ||
    typeof value.deliveryContext.isRedelivery !== "boolean"
  ) {
    throw new LineWebhookContractError();
  }

  return {
    webhookEventId: value.webhookEventId,
    destination,
    lineUserId: source.userId,
    lineMessageId: message.id,
    replyToken: value.replyToken,
    question,
    eventOccurredAt: eventDate.toISOString(),
    isRedelivery: value.deliveryContext.isRedelivery,
  };
}

export function parseLineWebhook(value: unknown): LineProductQuestionEvent[] {
  if (
    !isRecord(value) ||
    !boundedString(value.destination, 33) ||
    !LINE_USER_ID_PATTERN.test(value.destination) ||
    !Array.isArray(value.events) ||
    value.events.length > 100
  ) {
    throw new LineWebhookContractError();
  }

  const questions: LineProductQuestionEvent[] = [];
  for (const event of value.events) {
    if (!isRecord(event)) {
      throw new LineWebhookContractError();
    }
    const question = parseSupportedTextEvent(event, value.destination);
    if (question) {
      questions.push(question);
    }
  }
  return questions;
}
