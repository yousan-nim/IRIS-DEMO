import assert from "node:assert/strict";
import test from "node:test";
import { createLineReply } from "./client.ts";

test("LINE reply sends one plain-text message with the webhook reply token", async () => {
  const requests: unknown[] = [];
  const reply = createLineReply(
    {
      async replyMessage(request) {
        requests.push(request);
        return {};
      },
    },
    { supabaseUrl: "https://project-ref.supabase.co" },
  );

  await reply("reply-token-1", {
    text: "ชาเขียวราคา 420 บาทต่อลัง",
    products: [],
  });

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

test("LINE reply sends a Flex message when grounded products are present", async () => {
  const requests: unknown[] = [];
  const reply = createLineReply(
    {
      async replyMessage(request) {
        requests.push(request);
        return {};
      },
    },
    { supabaseUrl: "https://project-ref.supabase.co" },
  );

  await reply("reply-token-flex", {
    text: "พบสินค้าน้ำแร่ 1 รายการ",
    products: [
      {
        id: 1,
        sku: "IRIS-WATER-001",
        name: "น้ำแร่ธรรมชาติ",
        brand: "IRIS Pure",
        category: "น้ำดื่ม",
        description: null,
        packageSize: "600 มล. ต่อขวด",
        unitsPerCarton: 24,
        ingredients: null,
        allergenInformation: null,
        storageInstructions: null,
        countryOfOrigin: "ประเทศไทย",
        pricePerCarton: 180,
        stockCartons: 120,
        stockCheckedAt: "2026-12-10T00:00:00.000Z",
        imagePath: "products/iris-water-001.jpg",
        isActive: true,
      },
    ],
  });

  assert.equal(requests.length, 1);
  const request = requests[0] as {
    replyToken: string;
    messages: Array<{ type: string; altText?: string }>;
  };
  assert.equal(request.replyToken, "reply-token-flex");
  assert.equal(request.messages.length, 1);
  assert.equal(request.messages[0]?.type, "flex");
  assert.match(request.messages[0]?.altText ?? "", /น้ำแร่ธรรมชาติ/);
});
