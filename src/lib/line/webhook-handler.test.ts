import assert from "node:assert/strict";
import test from "node:test";
import {
  handleLineWebhookRequest,
  type LineWebhookHandlerDependencies,
} from "./webhook-handler.ts";

const destination = "U11111111111111111111111111111111";
const lineUserId = "U22222222222222222222222222222222";

function webhookBody(webhookEventId = "01LINEPRODUCTQATEST00000001") {
  return JSON.stringify({
    destination,
    events: [
      {
        type: "message",
        replyToken: "reply-token-1",
        source: { type: "user", userId: lineUserId },
        timestamp: 1_796_688_000_000,
        mode: "active",
        webhookEventId,
        deliveryContext: { isRedelivery: false },
        message: {
          id: "line-message-1",
          type: "text",
          text: "ชาเขียวราคาเท่าไร",
          quoteToken: "quote-token-1",
        },
      },
    ],
  });
}

function request(body: string, signature = "valid-signature") {
  return new Request("http://localhost/api/v1/line/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-line-signature": signature,
    },
    body,
  });
}

function dependencies(
  overrides: Partial<LineWebhookHandlerDependencies> = {},
): LineWebhookHandlerDependencies {
  return {
    channelSecret: "test-channel-secret",
    verifySignature: () => true,
    claim: async () => true,
    schedule: () => undefined,
    process: async () => undefined,
    ...overrides,
  };
}

async function errorCode(response: Response) {
  const body = (await response.json()) as { error: { code: string } };
  return body.error.code;
}

test("webhook verifies the exact raw body before parsing or persistence", async () => {
  const rawBody = webhookBody();
  let verifiedBody = "";
  let claims = 0;
  let schedules = 0;

  const response = await handleLineWebhookRequest(
    request(rawBody, "bad-signature"),
    dependencies({
      verifySignature: (body, secret, signature) => {
        verifiedBody = body;
        assert.equal(secret, "test-channel-secret");
        assert.equal(signature, "bad-signature");
        return false;
      },
      claim: async () => {
        claims += 1;
        return true;
      },
      schedule: () => {
        schedules += 1;
      },
    }),
  );

  assert.equal(response.status, 401);
  assert.equal(await errorCode(response), "INVALID_SIGNATURE");
  assert.equal(verifiedBody, rawBody);
  assert.equal(claims, 0);
  assert.equal(schedules, 0);
});

test("webhook returns 400 for signed malformed JSON", async () => {
  const response = await handleLineWebhookRequest(
    request("{"),
    dependencies(),
  );

  assert.equal(response.status, 400);
  assert.equal(await errorCode(response), "INVALID_WEBHOOK");
});

test("webhook accepts LINE endpoint verification with an empty event list", async () => {
  let schedules = 0;
  const response = await handleLineWebhookRequest(
    request(JSON.stringify({ destination, events: [] })),
    dependencies({
      schedule: () => {
        schedules += 1;
      },
    }),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(schedules, 0);
});

test("webhook claims once and defers processing until the scheduled callback", async () => {
  const scheduled: Array<() => Promise<void>> = [];
  const claimedIds: string[] = [];
  const processedIds: string[] = [];
  const response = await handleLineWebhookRequest(
    request(webhookBody()),
    dependencies({
      claim: async (event) => {
        claimedIds.push(event.webhookEventId);
        return true;
      },
      schedule: (task) => scheduled.push(task),
      process: async (event) => {
        processedIds.push(event.webhookEventId);
      },
    }),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(claimedIds, ["01LINEPRODUCTQATEST00000001"]);
  assert.equal(scheduled.length, 1);
  assert.deepEqual(processedIds, []);

  await scheduled[0]?.();
  assert.deepEqual(processedIds, ["01LINEPRODUCTQATEST00000001"]);
});

test("webhook does not schedule a duplicate or expose persistence errors", async () => {
  let schedules = 0;
  const duplicate = await handleLineWebhookRequest(
    request(webhookBody()),
    dependencies({
      claim: async () => false,
      schedule: () => {
        schedules += 1;
      },
    }),
  );
  assert.equal(duplicate.status, 200);
  assert.equal(schedules, 0);

  const failed = await handleLineWebhookRequest(
    request(webhookBody()),
    dependencies({
      claim: async () => {
        throw new Error("private database detail");
      },
    }),
  );
  assert.equal(failed.status, 500);
  assert.equal(await errorCode(failed), "INTERNAL_ERROR");
});
