import type { RpcInvoker } from "../product-qa/search-products.ts";

const LINE_USER_ID_PATTERN = /^U[0-9a-f]{32}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE_PATTERN = /^[0-9+() -]{8,32}$/;
const POSTAL_CODE_PATTERN = /^[0-9]{5}$/;
const ORDER_NUMBER_PATTERN = /^ORD-[0-9]{8}-[0-9]{8}$/;

export type LiffCheckoutInput = {
  requestId: string;
  recipientName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string | null;
  subdistrict: string;
  district: string;
  province: string;
  postalCode: string;
  notes: string | null;
};

export type LiffPlacedOrder = {
  orderId: string;
  orderNumber: string;
  status: "confirmed";
  paymentMethod: "cod";
  totalThb: number;
  placedAt: string;
};

export type LiffCheckoutResult =
  | { outcome: "CREATED"; order: LiffPlacedOrder }
  | {
      outcome: "EMPTY_CART" | "PRODUCT_UNAVAILABLE" | "INSUFFICIENT_STOCK";
    };

export class LiffCheckoutError extends Error {
  constructor() {
    super("LIFF checkout operation failed.");
    this.name = "LiffCheckoutError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBoundedText(value: string, maximum: number): boolean {
  return value === value.trim() && value.length >= 1 && value.length <= maximum;
}

function isOptionalBoundedText(
  value: string | null,
  maximum: number,
): boolean {
  return value === null || isBoundedText(value, maximum);
}

function isCheckoutInput(value: LiffCheckoutInput): boolean {
  return (
    UUID_PATTERN.test(value.requestId) &&
    isBoundedText(value.recipientName, 120) &&
    PHONE_PATTERN.test(value.phone) &&
    value.phone === value.phone.trim() &&
    isBoundedText(value.addressLine1, 250) &&
    isOptionalBoundedText(value.addressLine2, 250) &&
    isBoundedText(value.subdistrict, 120) &&
    isBoundedText(value.district, 120) &&
    isBoundedText(value.province, 120) &&
    POSTAL_CODE_PATTERN.test(value.postalCode) &&
    isOptionalBoundedText(value.notes, 500)
  );
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function mapCreatedOrder(row: Record<string, unknown>): LiffPlacedOrder {
  if (
    !UUID_PATTERN.test(typeof row.order_id === "string" ? row.order_id : "") ||
    typeof row.order_number !== "string" ||
    !ORDER_NUMBER_PATTERN.test(row.order_number) ||
    !isNonNegativeNumber(row.order_total_thb) ||
    typeof row.order_placed_at !== "string"
  ) {
    throw new LiffCheckoutError();
  }

  const placedAt = new Date(row.order_placed_at);
  if (!Number.isFinite(placedAt.getTime())) {
    throw new LiffCheckoutError();
  }

  return {
    orderId: row.order_id as string,
    orderNumber: row.order_number,
    status: "confirmed",
    paymentMethod: "cod",
    totalThb: row.order_total_thb,
    placedAt: placedAt.toISOString(),
  };
}

export async function createLineOrderFromCart(
  rpc: RpcInvoker,
  lineUserId: string,
  input: LiffCheckoutInput,
): Promise<LiffCheckoutResult> {
  if (!LINE_USER_ID_PATTERN.test(lineUserId) || !isCheckoutInput(input)) {
    throw new LiffCheckoutError();
  }

  let data: unknown;
  try {
    const result = await rpc("create_line_order_from_cart", {
      p_line_user_id: lineUserId,
      p_request_id: input.requestId,
      p_recipient_name: input.recipientName,
      p_phone: input.phone,
      p_address_line1: input.addressLine1,
      p_address_line2: input.addressLine2,
      p_subdistrict: input.subdistrict,
      p_district: input.district,
      p_province: input.province,
      p_postal_code: input.postalCode,
      p_notes: input.notes,
    });
    if (result.error) {
      throw new LiffCheckoutError();
    }
    data = result.data;
  } catch (error) {
    if (error instanceof LiffCheckoutError) {
      throw error;
    }
    throw new LiffCheckoutError();
  }

  if (!Array.isArray(data) || data.length !== 1 || !isRecord(data[0])) {
    throw new LiffCheckoutError();
  }

  const row = data[0];
  if (
    row.outcome === "EMPTY_CART" ||
    row.outcome === "PRODUCT_UNAVAILABLE" ||
    row.outcome === "INSUFFICIENT_STOCK"
  ) {
    return { outcome: row.outcome };
  }
  if (row.outcome !== "CREATED") {
    throw new LiffCheckoutError();
  }

  return { outcome: "CREATED", order: mapCreatedOrder(row) };
}
