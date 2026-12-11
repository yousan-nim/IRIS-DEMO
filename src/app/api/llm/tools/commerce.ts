import type OpenAI from "openai";
import { getLineCart } from "../../../../lib/liff/cart.ts";
import type { RpcInvoker } from "../../../../lib/supabase/rpc.ts";

const LINE_USER_ID_PATTERN = /^U[0-9a-f]{32}$/;
const SKU_PATTERN = /^IRIS-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE_PATTERN = /^[0-9+() -]{8,32}$/;
const POSTAL_CODE_PATTERN = /^[0-9]{5}$/;
const ORDER_NUMBER_PATTERN = /^ORD-[0-9]{8}-[0-9]{8}$/;

export class ToolArgumentsError extends Error {
  constructor() {
    super("Invalid commerce tool arguments.");
    this.name = "ToolArgumentsError";
  }
}

export class CommerceToolError extends Error {
  constructor() {
    super("Commerce tool failed.");
    this.name = "CommerceToolError";
  }
}

export type LineCommerceServerContext = {
  webhookEventId: string;
  lineUserId: string;
  checkoutConfirmed: boolean;
};

export type CommerceTool = {
  definition: OpenAI.Responses.FunctionTool;
  execute(argumentsJson: string): Promise<unknown>;
};

type ShippingAddress = {
  recipientName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string | null;
  subdistrict: string;
  district: string;
  province: string;
  postalCode: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(
  value: Record<string, unknown>,
  expected: string[],
): boolean {
  const actual = Object.keys(value).sort();
  const sortedExpected = [...expected].sort();
  return (
    actual.length === sortedExpected.length &&
    actual.every((key, index) => key === sortedExpected[index])
  );
}

function parseObject(argumentsJson: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(argumentsJson) as unknown;
  } catch {
    throw new ToolArgumentsError();
  }
  if (!isRecord(value)) {
    throw new ToolArgumentsError();
  }
  return value;
}

function parseEmpty(argumentsJson: string): Record<string, never> {
  const value = parseObject(argumentsJson);
  if (!hasExactKeys(value, [])) {
    throw new ToolArgumentsError();
  }
  return {};
}

function isSku(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 64 &&
    SKU_PATTERN.test(value)
  );
}

function parseCartMutation(argumentsJson: string): {
  sku: string;
  quantityCartons: number;
} {
  const value = parseObject(argumentsJson);
  if (
    !hasExactKeys(value, ["sku", "quantityCartons"]) ||
    !isSku(value.sku) ||
    !Number.isSafeInteger(value.quantityCartons) ||
    (value.quantityCartons as number) < 1 ||
    (value.quantityCartons as number) > 99
  ) {
    throw new ToolArgumentsError();
  }
  return {
    sku: value.sku,
    quantityCartons: value.quantityCartons as number,
  };
}

function boundedText(
  value: unknown,
  maximum: number,
): value is string {
  return (
    typeof value === "string" &&
    value === value.trim() &&
    value.length >= 1 &&
    value.length <= maximum
  );
}

function parseAddress(argumentsJson: string): ShippingAddress {
  const value = parseObject(argumentsJson);
  if (
    !hasExactKeys(value, [
      "recipientName",
      "phone",
      "addressLine1",
      "addressLine2",
      "subdistrict",
      "district",
      "province",
      "postalCode",
    ]) ||
    !boundedText(value.recipientName, 120) ||
    typeof value.phone !== "string" ||
    value.phone !== value.phone.trim() ||
    !PHONE_PATTERN.test(value.phone) ||
    !boundedText(value.addressLine1, 250) ||
    !(
      value.addressLine2 === null ||
      boundedText(value.addressLine2, 250)
    ) ||
    !boundedText(value.subdistrict, 120) ||
    !boundedText(value.district, 120) ||
    !boundedText(value.province, 120) ||
    typeof value.postalCode !== "string" ||
    !POSTAL_CODE_PATTERN.test(value.postalCode)
  ) {
    throw new ToolArgumentsError();
  }
  return value as ShippingAddress;
}

async function invoke(
  rpc: RpcInvoker,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  try {
    const result = await rpc(name, args);
    if (result.error) {
      throw new CommerceToolError();
    }
    return result.data;
  } catch (error) {
    if (error instanceof CommerceToolError) {
      throw error;
    }
    throw new CommerceToolError();
  }
}

function oneRow(value: unknown): Record<string, unknown> {
  if (!Array.isArray(value) || value.length !== 1 || !isRecord(value[0])) {
    throw new CommerceToolError();
  }
  return value[0];
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function mapCartMutation(value: unknown): Record<string, unknown> {
  const row = oneRow(value);
  if (!isSku(row.sku)) {
    throw new CommerceToolError();
  }
  if (
    row.outcome === "NOT_FOUND" ||
    row.outcome === "PRODUCT_UNAVAILABLE"
  ) {
    return { outcome: row.outcome, sku: row.sku };
  }
  if (row.outcome === "INSUFFICIENT_STOCK") {
    if (!boundedText(row.product_name, 250)) {
      throw new CommerceToolError();
    }
    return {
      outcome: row.outcome,
      sku: row.sku,
      productName: row.product_name,
    };
  }
  if (
    !(row.outcome === "ADDED" ||
      row.outcome === "UPDATED" ||
      row.outcome === "REMOVED") ||
    typeof row.cart_id !== "string" ||
    !UUID_PATTERN.test(row.cart_id) ||
    !boundedText(row.product_name, 250) ||
    !(
      (row.outcome === "REMOVED" && row.item_quantity_cartons === null) ||
      (Number.isSafeInteger(row.item_quantity_cartons) &&
        (row.item_quantity_cartons as number) > 0)
    ) ||
    !Number.isSafeInteger(row.cart_quantity_cartons) ||
    (row.cart_quantity_cartons as number) < 0 ||
    !isNonNegativeNumber(row.cart_total_thb)
  ) {
    throw new CommerceToolError();
  }
  return {
    outcome: row.outcome,
    cartId: row.cart_id,
    sku: row.sku,
    productName: row.product_name,
    itemQuantityCartons: row.item_quantity_cartons,
    cartQuantityCartons: row.cart_quantity_cartons,
    cartTotalThb: row.cart_total_thb,
  };
}

function mapAddressRow(value: unknown):
  | { outcome: "ADDRESS_REQUIRED" }
  | { outcome: "FOUND" | "SAVED"; address: ShippingAddress } {
  const row = oneRow(value);
  if (row.outcome === "ADDRESS_REQUIRED") {
    return { outcome: row.outcome };
  }
  if (
    !(row.outcome === "FOUND" || row.outcome === "SAVED") ||
    !boundedText(row.recipient_name, 120) ||
    typeof row.phone !== "string" ||
    !PHONE_PATTERN.test(row.phone) ||
    !boundedText(row.address_line1, 250) ||
    !(
      row.address_line2 === null || boundedText(row.address_line2, 250)
    ) ||
    !boundedText(row.subdistrict, 120) ||
    !boundedText(row.district, 120) ||
    !boundedText(row.province, 120) ||
    typeof row.postal_code !== "string" ||
    !POSTAL_CODE_PATTERN.test(row.postal_code)
  ) {
    throw new CommerceToolError();
  }
  return {
    outcome: row.outcome,
    address: {
      recipientName: row.recipient_name,
      phone: row.phone,
      addressLine1: row.address_line1,
      addressLine2: row.address_line2,
      subdistrict: row.subdistrict,
      district: row.district,
      province: row.province,
      postalCode: row.postal_code,
    },
  };
}

function mapCheckout(value: unknown): Record<string, unknown> {
  const row = oneRow(value);
  if (
    row.outcome === "CONFIRMATION_REQUIRED" ||
    row.outcome === "ADDRESS_REQUIRED" ||
    row.outcome === "EMPTY_CART" ||
    row.outcome === "PRODUCT_UNAVAILABLE" ||
    row.outcome === "INSUFFICIENT_STOCK"
  ) {
    return { outcome: row.outcome };
  }
  if (
    row.outcome !== "CREATED" ||
    typeof row.order_id !== "string" ||
    !UUID_PATTERN.test(row.order_id) ||
    typeof row.order_number !== "string" ||
    !ORDER_NUMBER_PATTERN.test(row.order_number) ||
    !isNonNegativeNumber(row.order_total_thb) ||
    typeof row.order_placed_at !== "string" ||
    !Number.isFinite(new Date(row.order_placed_at).getTime()) ||
    row.payment_method !== "cod"
  ) {
    throw new CommerceToolError();
  }
  return {
    outcome: row.outcome,
    orderId: row.order_id,
    orderNumber: row.order_number,
    totalThb: row.order_total_thb,
    placedAt: new Date(row.order_placed_at).toISOString(),
    paymentMethod: "cod",
  };
}

const emptyParameters = {
  type: "object",
  properties: {},
  required: [],
  additionalProperties: false,
} as const;

const cartParameters = {
  type: "object",
  properties: {
    sku: {
      type: "string",
      pattern: "^IRIS-[A-Z0-9]+(?:-[A-Z0-9]+)*$",
      maxLength: 64,
      description: "SKU ของสินค้า",
    },
    quantityCartons: {
      type: "integer",
      minimum: 1,
      maximum: 99,
      description: "จำนวนกล่องหรือลังที่จะเปลี่ยน",
    },
  },
  required: ["sku", "quantityCartons"],
  additionalProperties: false,
} as const;

const addressParameters = {
  type: "object",
  properties: {
    recipientName: { type: "string", minLength: 1, maxLength: 120 },
    phone: { type: "string", minLength: 8, maxLength: 32 },
    addressLine1: { type: "string", minLength: 1, maxLength: 250 },
    addressLine2: { type: ["string", "null"], maxLength: 250 },
    subdistrict: { type: "string", minLength: 1, maxLength: 120 },
    district: { type: "string", minLength: 1, maxLength: 120 },
    province: { type: "string", minLength: 1, maxLength: 120 },
    postalCode: { type: "string", pattern: "^[0-9]{5}$" },
  },
  required: [
    "recipientName",
    "phone",
    "addressLine1",
    "addressLine2",
    "subdistrict",
    "district",
    "province",
    "postalCode",
  ],
  additionalProperties: false,
} as const;

function definition(
  name: string,
  description: string,
  parameters: OpenAI.Responses.FunctionTool["parameters"],
): OpenAI.Responses.FunctionTool {
  return { type: "function", name, description, strict: true, parameters };
}

function assertServerContext(
  context: LineCommerceServerContext,
): void {
  if (
    context.webhookEventId.length < 1 ||
    context.webhookEventId.length > 64 ||
    !LINE_USER_ID_PATTERN.test(context.lineUserId) ||
    typeof context.checkoutConfirmed !== "boolean"
  ) {
    throw new CommerceToolError();
  }
}

export function createCommerceTools(
  rpc: RpcInvoker,
  context: LineCommerceServerContext,
): CommerceTool[] {
  assertServerContext(context);
  const identity = {
    p_webhook_event_id: context.webhookEventId,
    p_line_user_id: context.lineUserId,
  };

  const changeCart = async (
    operation: "ADD" | "REMOVE",
    argumentsJson: string,
  ): Promise<unknown> => {
    const input = parseCartMutation(argumentsJson);
    const data = await invoke(rpc, "change_line_cart_item_once", {
      ...identity,
      p_operation: operation,
      p_sku: input.sku,
      p_quantity_cartons: input.quantityCartons,
    });
    return mapCartMutation(data);
  };

  return [
    {
      definition: definition(
        "get_cart",
        "อ่านสินค้า จำนวน และยอดรวมล่าสุดในตะกร้าของผู้ใช้ LINE คนปัจจุบัน",
        emptyParameters,
      ),
      async execute(argumentsJson) {
        parseEmpty(argumentsJson);
        try {
          const cart = await getLineCart(rpc, context.lineUserId);
          return { outcome: "FOUND", ...cart };
        } catch {
          throw new CommerceToolError();
        }
      },
    },
    {
      definition: definition(
        "add_to_cart",
        "เพิ่มสินค้าตาม SKU ลงตะกร้าของผู้ใช้ LINE คนปัจจุบัน",
        cartParameters,
      ),
      execute: (argumentsJson) => changeCart("ADD", argumentsJson),
    },
    {
      definition: definition(
        "remove_from_cart",
        "ลดจำนวนสินค้าตาม SKU ออกจากตะกร้าของผู้ใช้ LINE คนปัจจุบัน",
        cartParameters,
      ),
      execute: (argumentsJson) => changeCart("REMOVE", argumentsJson),
    },
    {
      definition: definition(
        "get_shipping_address",
        "อ่านที่อยู่จัดส่งปัจจุบันของผู้ใช้ LINE คนปัจจุบัน",
        emptyParameters,
      ),
      async execute(argumentsJson) {
        parseEmpty(argumentsJson);
        return mapAddressRow(
          await invoke(rpc, "get_line_shipping_address", identity),
        );
      },
    },
    {
      definition: definition(
        "save_shipping_address",
        "บันทึกหรือแก้ไขที่อยู่จัดส่งที่ผู้ใช้ระบุครบถ้วน",
        addressParameters,
      ),
      async execute(argumentsJson) {
        const address = parseAddress(argumentsJson);
        return mapAddressRow(
          await invoke(rpc, "save_line_shipping_address", {
            ...identity,
            p_recipient_name: address.recipientName,
            p_phone: address.phone,
            p_address_line1: address.addressLine1,
            p_address_line2: address.addressLine2,
            p_subdistrict: address.subdistrict,
            p_district: address.district,
            p_province: address.province,
            p_postal_code: address.postalCode,
          }),
        );
      },
    },
    {
      definition: definition(
        "checkout_cart",
        "ตรวจตะกร้า ที่อยู่ และสร้างออเดอร์เก็บเงินปลายทางเมื่อ backend ยืนยันคำสั่งปัจจุบันแล้ว",
        emptyParameters,
      ),
      async execute(argumentsJson) {
        parseEmpty(argumentsJson);
        return mapCheckout(
          await invoke(rpc, "checkout_line_cart_once", {
            ...identity,
            p_confirmed: context.checkoutConfirmed,
          }),
        );
      },
    },
  ];
}
