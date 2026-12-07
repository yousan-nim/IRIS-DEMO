import assert from "node:assert/strict";
import test from "node:test";
import {
  LineWebhookContractError,
  parseLineWebhook,
} from "./contracts.ts";

const destination = "U11111111111111111111111111111111";
const lineUserId = "U22222222222222222222222222222222";

function textEvent(overrides: Record<string, unknown> = {}) {
  return {
    type: "message",
    replyToken: "reply-token-1",
    source: { type: "user", userId: lineUserId },
    timestamp: 1_796_688_000_000,
    mode: "active",
    webhookEventId: "01LINEPRODUCTQATEST00000001",
    deliveryContext: { isRedelivery: false },
    message: {
      id: "line-message-1",
      type: "text",
      text: "  ชาเขียวราคาเท่าไร  ",
      quoteToken: "quote-token-1",
    },
    ...overrides,
  };
}

test("parseLineWebhook accepts LINE endpoint verification with no events", () => {
  assert.deepEqual(parseLineWebhook({ destination, events: [] }), []);
});

test("parseLineWebhook extracts one-to-one text questions and ignores unsupported events", () => {
  const events = parseLineWebhook({
    destination,
    events: [
      { type: "follow" },
      textEvent({ source: { type: "group", groupId: "group-1" } }),
      textEvent({ message: { id: "image-1", type: "image" } }),
      textEvent(),
    ],
  });

  assert.deepEqual(events, [
    {
      webhookEventId: "01LINEPRODUCTQATEST00000001",
      destination,
      lineUserId,
      lineMessageId: "line-message-1",
      replyToken: "reply-token-1",
      question: "ชาเขียวราคาเท่าไร",
      eventOccurredAt: "2026-12-08T00:00:00.000Z",
      isRedelivery: false,
    },
  ]);
});

test("parseLineWebhook rejects malformed supported events and unsafe questions", () => {
  assert.throws(
    () => parseLineWebhook({ destination: "invalid", events: [] }),
    LineWebhookContractError,
  );
  assert.throws(
    () =>
      parseLineWebhook({
        destination,
        events: [textEvent({ replyToken: "" })],
      }),
    LineWebhookContractError,
  );
  assert.throws(
    () =>
      parseLineWebhook({
        destination,
        events: [
          textEvent({
            message: {
              id: "line-message-1",
              type: "text",
              text: "x".repeat(1_001),
            },
          }),
        ],
      }),
    LineWebhookContractError,
  );
});
