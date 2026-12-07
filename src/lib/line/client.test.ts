import assert from "node:assert/strict";
import test from "node:test";
import { createLineReply } from "./client.ts";

test("LINE reply sends one plain-text message with the webhook reply token", async () => {
  const requests: unknown[] = [];
  const reply = createLineReply({
    async replyMessage(request) {
      requests.push(request);
      return {};
    },
  });

  await reply("reply-token-1", "ชาเขียวราคา 420 บาทต่อลัง");

  assert.deepEqual(requests, [
    {
      replyToken: "reply-token-1",
      messages: [
        {
          type: "text",
          text: "ชาเขียวราคา 420 บาทต่อลัง",
        },
      ],
    },
  ]);
});
