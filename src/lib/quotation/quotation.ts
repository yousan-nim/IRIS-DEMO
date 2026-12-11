import type { RpcInvoker } from "../supabase/rpc.ts";

const LINE_USER_ID_PATTERN = /^U[0-9a-f]{32}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ORDER_NUMBER_PATTERN = /^ORD-[0-9]{8}-[0-9]{8}$/;
const SKU_PATTERN = /^IRIS-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const PHONE_PATTERN = /^[0-9+() -]{8,32}$/;
const POSTAL_CODE_PATTERN = /^[0-9]{5}$/;
const ORDER_STATUSES = new Set([
  "pending",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
] as const);
const PAYMENT_STATUSES = new Set([
  "unpaid",
  "pending",
  "paid",
  "failed",
  "refunded",
] as const);

export type QuotationAddress = {
  recipientName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string | null;
  subdistrict: string;
  district: string;
  province: string;
  postalCode: string;
  countryCode: "TH";
};

export type QuotationItem = {
  sku: string;
  productName: string;
  quantityCartons: number;
  unitPriceThb: number;
  discountThb: number;
  lineSubtotalThb: number;
  lineTotalThb: number;
};

export type LineOrderQuotation = {
  orderId: string;
  orderNumber: string;
  status:
    | "pending"
    | "confirmed"
    | "processing"
    | "shipped"
    | "delivered"
    | "cancelled";
  paymentStatus: "unpaid" | "pending" | "paid" | "failed" | "refunded";
  paymentMethod: "cod";
  currency: "THB";
  placedAt: string;
  subtotalThb: number;
  discountThb: number;
  shippingFeeThb: number;
  taxThb: number;
  grandTotalThb: number;
  address: QuotationAddress;
  items: QuotationItem[];
};

export class QuotationDataError extends Error {
  constructor() {
    super("Quotation data failed.");
    this.name = "QuotationDataError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundedText(value: unknown, maximum: number): value is string {
  return (
    typeof value === "string" &&
    value === value.trim() &&
    value.length >= 1 &&
    value.length <= maximum
  );
}

function isMoney(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isIsoDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    Number.isFinite(new Date(value).getTime())
  );
}

function moneyEquals(left: number, right: number): boolean {
  return Math.abs(left - right) < 0.005;
}

function mapAddress(value: unknown): QuotationAddress {
  if (
    !isRecord(value) ||
    !boundedText(value.recipientName, 120) ||
    typeof value.phone !== "string" ||
    !PHONE_PATTERN.test(value.phone) ||
    !boundedText(value.addressLine1, 250) ||
    !(value.addressLine2 === null || boundedText(value.addressLine2, 250)) ||
    !boundedText(value.subdistrict, 120) ||
    !boundedText(value.district, 120) ||
    !boundedText(value.province, 120) ||
    typeof value.postalCode !== "string" ||
    !POSTAL_CODE_PATTERN.test(value.postalCode) ||
    value.countryCode !== "TH"
  ) {
    throw new QuotationDataError();
  }
  return value as QuotationAddress;
}

function mapItem(value: unknown): QuotationItem {
  if (
    !isRecord(value) ||
    typeof value.sku !== "string" ||
    !SKU_PATTERN.test(value.sku) ||
    !boundedText(value.productName, 250) ||
    !Number.isSafeInteger(value.quantityCartons) ||
    (value.quantityCartons as number) < 1 ||
    !isMoney(value.unitPriceThb) ||
    !isMoney(value.discountThb) ||
    !isMoney(value.lineSubtotalThb) ||
    !isMoney(value.lineTotalThb)
  ) {
    throw new QuotationDataError();
  }
  return value as QuotationItem;
}

function mapQuotation(value: unknown): LineOrderQuotation {
  if (
    !isRecord(value) ||
    typeof value.orderId !== "string" ||
    !UUID_PATTERN.test(value.orderId) ||
    typeof value.orderNumber !== "string" ||
    !ORDER_NUMBER_PATTERN.test(value.orderNumber) ||
    typeof value.status !== "string" ||
    !ORDER_STATUSES.has(value.status as LineOrderQuotation["status"]) ||
    typeof value.paymentStatus !== "string" ||
    !PAYMENT_STATUSES.has(
      value.paymentStatus as LineOrderQuotation["paymentStatus"],
    ) ||
    value.paymentMethod !== "cod" ||
    value.currency !== "THB" ||
    !isIsoDate(value.placedAt) ||
    !isMoney(value.subtotalThb) ||
    !isMoney(value.discountThb) ||
    !isMoney(value.shippingFeeThb) ||
    !isMoney(value.taxThb) ||
    !isMoney(value.grandTotalThb) ||
    !Array.isArray(value.items) ||
    value.items.length < 1 ||
    value.items.length > 100
  ) {
    throw new QuotationDataError();
  }

  const items = value.items.map(mapItem);
  const itemTotal = items.reduce((sum, item) => sum + item.lineTotalThb, 0);
  if (
    items.some(
      (item) =>
        !moneyEquals(
          item.lineSubtotalThb,
          item.quantityCartons * item.unitPriceThb,
        ) ||
        !moneyEquals(
          item.lineTotalThb,
          item.lineSubtotalThb - item.discountThb,
        ),
    ) ||
    !moneyEquals(value.subtotalThb, itemTotal) ||
    !moneyEquals(
      value.grandTotalThb,
      value.subtotalThb -
        value.discountThb +
        value.shippingFeeThb +
        value.taxThb,
    )
  ) {
    throw new QuotationDataError();
  }

  return {
    orderId: value.orderId,
    orderNumber: value.orderNumber,
    status: value.status as LineOrderQuotation["status"],
    paymentStatus: value.paymentStatus as LineOrderQuotation["paymentStatus"],
    paymentMethod: value.paymentMethod,
    currency: value.currency,
    placedAt: new Date(value.placedAt).toISOString(),
    subtotalThb: value.subtotalThb,
    discountThb: value.discountThb,
    shippingFeeThb: value.shippingFeeThb,
    taxThb: value.taxThb,
    grandTotalThb: value.grandTotalThb,
    address: mapAddress(value.address),
    items,
  };
}

export async function getLineOrderQuotation(
  rpc: RpcInvoker,
  orderId: string,
  lineUserId: string,
): Promise<LineOrderQuotation | null> {
  if (!UUID_PATTERN.test(orderId) || !LINE_USER_ID_PATTERN.test(lineUserId)) {
    throw new QuotationDataError();
  }

  let data: unknown;
  try {
    const result = await rpc("get_line_order_quotation", {
      p_order_id: orderId,
      p_line_user_id: lineUserId,
    });
    if (result.error) {
      throw new QuotationDataError();
    }
    data = result.data;
  } catch (error) {
    if (error instanceof QuotationDataError) {
      throw error;
    }
    throw new QuotationDataError();
  }

  return data === null ? null : mapQuotation(data);
}
