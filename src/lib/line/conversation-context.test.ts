import assert from "node:assert/strict";
import test from "node:test";
import {
  getLineConversationContext,
  LineConversationContextError,
  saveLineConversationContext,
} from "./conversation-context.ts";

const identity = {
  webhookEventId: "01LINECOMMERCE000000000000001",
  lineUserId: "U22222222222222222222222222222222",
};

test("expired or missing conversation context becomes an empty context", async () => {
  const context = await getLineConversationContext(
    async () => ({ data: [], error: null }),
    identity,
  );
  assert.deepEqual(context, {
    lastProductSkus: [],
    lastIntent: "NONE",
    pendingAction: null,
  });
});

test("conversation context validates and maps the server row", async () => {
  let capturedName = "";
  let capturedArguments: Record<string, unknown> = {};
  const context = await getLineConversationContext(async (name, args) => {
    capturedName = name;
    capturedArguments = args;
    return {
      data: [
        {
          last_product_skus: ["IRIS-WATER-001"],
          last_intent: "PRODUCT_SEARCH",
          pending_action: null,
          expires_at: "2026-12-11T10:30:00.000Z",
        },
      ],
      error: null,
    };
  }, identity);

  assert.equal(capturedName, "get_line_conversation_context");
  assert.deepEqual(capturedArguments, {
    p_webhook_event_id: identity.webhookEventId,
    p_line_user_id: identity.lineUserId,
  });
  assert.deepEqual(context, {
    lastProductSkus: ["IRIS-WATER-001"],
    lastIntent: "PRODUCT_SEARCH",
    pendingAction: null,
  });
});

test("saving context writes only bounded non-message state", async () => {
  let captured: { name: string; args: Record<string, unknown> } | undefined;
  const saved = await saveLineConversationContext(
    async (name, args) => {
      captured = { name, args };
      return {
        data: [
          {
            last_product_skus: ["IRIS-WATER-001"],
            last_intent: "CART_UPDATE",
            pending_action: null,
            expires_at: "2026-12-11T10:30:00.000Z",
          },
        ],
        error: null,
      };
    },
    identity,
    {
      lastProductSkus: ["IRIS-WATER-001"],
      lastIntent: "CART_UPDATE",
      pendingAction: null,
    },
  );

  assert.deepEqual(captured, {
    name: "save_line_conversation_context",
    args: {
      p_webhook_event_id: identity.webhookEventId,
      p_line_user_id: identity.lineUserId,
      p_last_product_skus: ["IRIS-WATER-001"],
      p_last_intent: "CART_UPDATE",
      p_pending_action: null,
    },
  });
  assert.deepEqual(saved, {
    lastProductSkus: ["IRIS-WATER-001"],
    lastIntent: "CART_UPDATE",
    pendingAction: null,
  });
});

test("conversation adapter rejects malformed and excessive context", async () => {
  await assert.rejects(
    getLineConversationContext(
      async () => ({
        data: [
          {
            last_product_skus: ["OTHER-WATER-001"],
            last_intent: "PRODUCT_SEARCH",
            pending_action: null,
            expires_at: "invalid",
          },
        ],
        error: null,
      }),
      identity,
    ),
    LineConversationContextError,
  );

  await assert.rejects(
    saveLineConversationContext(
      async () => ({ data: [], error: null }),
      identity,
      {
        lastProductSkus: Array.from({ length: 6 }, (_, index) => `IRIS-X-${index}`),
        lastIntent: "CART_UPDATE",
        pendingAction: null,
      },
    ),
    LineConversationContextError,
  );
});
