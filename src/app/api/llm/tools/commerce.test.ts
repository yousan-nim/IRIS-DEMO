import assert from "node:assert/strict";
import test from "node:test";
import {
  createCommerceTools,
  ToolArgumentsError,
} from "./commerce.ts";

const serverContext = {
  webhookEventId: "01LINECOMMERCE000000000000001",
  lineUserId: "U22222222222222222222222222222222",
  checkoutConfirmed: false,
};

function findTool(
  tools: ReturnType<typeof createCommerceTools>,
  name: string,
) {
  const tool = tools.find((candidate) => candidate.definition.name === name);
  assert.ok(tool, `missing ${name}`);
  return tool;
}

test("commerce registry exposes six strict tools without identity arguments", () => {
  const tools = createCommerceTools(async () => ({ data: [], error: null }), serverContext);

  assert.deepEqual(
    tools.map((tool) => tool.definition.name),
    [
      "get_cart",
      "add_to_cart",
      "remove_from_cart",
      "get_shipping_address",
      "save_shipping_address",
      "checkout_cart",
    ],
  );
  for (const tool of tools) {
    assert.equal(tool.definition.strict, true);
    const parameters = tool.definition.parameters as {
      properties?: Record<string, unknown>;
    };
    assert.equal("lineUserId" in (parameters.properties ?? {}), false);
    assert.equal("webhookEventId" in (parameters.properties ?? {}), false);
    assert.equal("confirmed" in (parameters.properties ?? {}), false);
  }
});

test("get_cart returns validated server totals for the verified LINE user", async () => {
  let capturedName = "";
  let capturedArguments: Record<string, unknown> = {};
  const tools = createCommerceTools(async (name, args) => {
    capturedName = name;
    capturedArguments = args;
    return {
      data: [
        {
          sku: "IRIS-WATER-001",
          product_name: "น้ำแร่ธรรมชาติ",
          package_size: "600 มล. ต่อขวด",
          unit_price_thb: 180,
          quantity_cartons: 2,
          stock_cartons: 120,
          is_available: true,
          line_total_thb: 360,
        },
      ],
      error: null,
    };
  }, serverContext);

  const result = await findTool(tools, "get_cart").execute("{}");

  assert.equal(capturedName, "get_line_cart");
  assert.deepEqual(capturedArguments, {
    p_line_user_id: serverContext.lineUserId,
  });
  assert.deepEqual(result, {
    outcome: "FOUND",
    items: [
      {
        sku: "IRIS-WATER-001",
        name: "น้ำแร่ธรรมชาติ",
        packageSize: "600 มล. ต่อขวด",
        unitPriceThb: 180,
        quantityCartons: 2,
        stockCartons: 120,
        isAvailable: true,
        lineTotalThb: 360,
      },
    ],
    totalQuantityCartons: 2,
    totalThb: 360,
  });
});

test("cart mutation tools inject verified identity and reject loose model arguments", async () => {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const tools = createCommerceTools(async (name, args) => {
    calls.push({ name, args });
    return {
      data: [
        {
          outcome: name === "change_line_cart_item_once" ? "UPDATED" : "BROKEN",
          cart_id: "40000000-0000-4000-8000-000000000001",
          sku: "IRIS-WATER-001",
          product_name: "น้ำแร่ธรรมชาติ",
          item_quantity_cartons: 2,
          cart_quantity_cartons: 2,
          cart_total_thb: 360,
        },
      ],
      error: null,
    };
  }, serverContext);

  const addResult = await findTool(tools, "add_to_cart").execute(
    JSON.stringify({ sku: "IRIS-WATER-001", quantityCartons: 2 }),
  );
  const removeResult = await findTool(tools, "remove_from_cart").execute(
    JSON.stringify({ sku: "IRIS-WATER-001", quantityCartons: 1 }),
  );

  assert.deepEqual(calls, [
    {
      name: "change_line_cart_item_once",
      args: {
        p_webhook_event_id: serverContext.webhookEventId,
        p_line_user_id: serverContext.lineUserId,
        p_operation: "ADD",
        p_sku: "IRIS-WATER-001",
        p_quantity_cartons: 2,
      },
    },
    {
      name: "change_line_cart_item_once",
      args: {
        p_webhook_event_id: serverContext.webhookEventId,
        p_line_user_id: serverContext.lineUserId,
        p_operation: "REMOVE",
        p_sku: "IRIS-WATER-001",
        p_quantity_cartons: 1,
      },
    },
  ]);
  assert.deepEqual(addResult, {
    outcome: "UPDATED",
    cartId: "40000000-0000-4000-8000-000000000001",
    sku: "IRIS-WATER-001",
    productName: "น้ำแร่ธรรมชาติ",
    itemQuantityCartons: 2,
    cartQuantityCartons: 2,
    cartTotalThb: 360,
  });
  assert.deepEqual(removeResult, addResult);

  await assert.rejects(
    findTool(tools, "add_to_cart").execute(
      JSON.stringify({
        sku: "IRIS-WATER-001",
        quantityCartons: 2,
        lineUserId: "U99999999999999999999999999999999",
      }),
    ),
    ToolArgumentsError,
  );
  await assert.rejects(
    findTool(tools, "remove_from_cart").execute(
      JSON.stringify({ sku: "IRIS-WATER-001", quantityCartons: 0 }),
    ),
    ToolArgumentsError,
  );
  assert.equal(calls.length, 2);
});

test("address tools read and save only the verified account address", async () => {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const addressRow = {
    outcome: "FOUND",
    recipient_name: "สมหญิง จริงใจ",
    phone: "0899999999",
    address_line1: "88 ถนนสุขุมวิท",
    address_line2: null,
    subdistrict: "บางนา",
    district: "บางนา",
    province: "กรุงเทพมหานคร",
    postal_code: "10260",
  };
  const tools = createCommerceTools(async (name, args) => {
    calls.push({ name, args });
    return {
      data: [name === "save_line_shipping_address" ? { ...addressRow, outcome: "SAVED" } : addressRow],
      error: null,
    };
  }, serverContext);

  const found = await findTool(tools, "get_shipping_address").execute("{}");
  const saved = await findTool(tools, "save_shipping_address").execute(
    JSON.stringify({
      recipientName: "สมหญิง จริงใจ",
      phone: "0899999999",
      addressLine1: "88 ถนนสุขุมวิท",
      addressLine2: null,
      subdistrict: "บางนา",
      district: "บางนา",
      province: "กรุงเทพมหานคร",
      postalCode: "10260",
    }),
  );

  assert.deepEqual(found, {
    outcome: "FOUND",
    address: {
      recipientName: "สมหญิง จริงใจ",
      phone: "0899999999",
      addressLine1: "88 ถนนสุขุมวิท",
      addressLine2: null,
      subdistrict: "บางนา",
      district: "บางนา",
      province: "กรุงเทพมหานคร",
      postalCode: "10260",
    },
  });
  assert.deepEqual(saved, { ...found, outcome: "SAVED" });
  assert.deepEqual(calls[0], {
    name: "get_line_shipping_address",
    args: {
      p_webhook_event_id: serverContext.webhookEventId,
      p_line_user_id: serverContext.lineUserId,
    },
  });
  assert.deepEqual(calls[1]?.args, {
    p_webhook_event_id: serverContext.webhookEventId,
    p_line_user_id: serverContext.lineUserId,
    p_recipient_name: "สมหญิง จริงใจ",
    p_phone: "0899999999",
    p_address_line1: "88 ถนนสุขุมวิท",
    p_address_line2: null,
    p_subdistrict: "บางนา",
    p_district: "บางนา",
    p_province: "กรุงเทพมหานคร",
    p_postal_code: "10260",
  });
});

test("checkout_cart uses only the code-derived confirmation flag", async () => {
  const captured: Record<string, unknown>[] = [];
  const tools = createCommerceTools(async (_name, args) => {
    captured.push(args);
    return {
      data: [
        {
          outcome: "CONFIRMATION_REQUIRED",
          order_id: null,
          order_number: null,
          order_total_thb: null,
          order_placed_at: null,
          payment_method: null,
        },
      ],
      error: null,
    };
  }, serverContext);

  assert.deepEqual(
    await findTool(tools, "checkout_cart").execute("{}"),
    { outcome: "CONFIRMATION_REQUIRED" },
  );
  assert.deepEqual(captured, [
    {
      p_webhook_event_id: serverContext.webhookEventId,
      p_line_user_id: serverContext.lineUserId,
      p_confirmed: false,
    },
  ]);
  await assert.rejects(
    findTool(tools, "checkout_cart").execute('{"confirmed":true}'),
    ToolArgumentsError,
  );
});

test("commerce tools hide provider errors and reject malformed rows", async () => {
  const failedTools = createCommerceTools(async () => ({
    data: null,
    error: { message: "private database detail" },
  }), serverContext);
  await assert.rejects(findTool(failedTools, "get_cart").execute("{}"));

  const malformedTools = createCommerceTools(async () => ({
    data: [{ outcome: "CREATED", order_id: "not-a-uuid" }],
    error: null,
  }), { ...serverContext, checkoutConfirmed: true });
  await assert.rejects(findTool(malformedTools, "checkout_cart").execute("{}"));
});
