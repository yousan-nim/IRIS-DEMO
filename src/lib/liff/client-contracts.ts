import type { LiffCart, LiffCartItem } from "./cart.ts";
import type { LiffPlacedOrder } from "./checkout.ts";

const SKU_PATTERN = /^IRIS-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ORDER_NUMBER_PATTERN = /^ORD-[0-9]{8}-[0-9]{8}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function parseItem(value: unknown): LiffCartItem {
  if (
    !isRecord(value) ||
    typeof value.sku !== "string" ||
    !SKU_PATTERN.test(value.sku) ||
    value.sku.length > 64 ||
    typeof value.name !== "string" ||
    value.name.length < 1 ||
    value.name.length > 300 ||
    !(value.packageSize === null ||
      (typeof value.packageSize === "string" && value.packageSize.length <= 200)) ||
    !isNonNegativeNumber(value.unitPriceThb) ||
    !Number.isSafeInteger(value.quantityCartons) ||
    (value.quantityCartons as number) < 1 ||
    !Number.isSafeInteger(value.stockCartons) ||
    (value.stockCartons as number) < 0 ||
    typeof value.isAvailable !== "boolean" ||
    !isNonNegativeNumber(value.lineTotalThb)
  ) {
    throw new Error("Invalid cart response.");
  }

  return {
    sku: value.sku,
    name: value.name,
    packageSize: value.packageSize,
    unitPriceThb: value.unitPriceThb,
    quantityCartons: value.quantityCartons as number,
    stockCartons: value.stockCartons as number,
    isAvailable: value.isAvailable,
    lineTotalThb: value.lineTotalThb,
  };
}

export function parseCartApiResponse(value: unknown): LiffCart {
  if (!isRecord(value) || !isRecord(value.data)) {
    throw new Error("Invalid cart response.");
  }

  const data = value.data;
  const rawItems = data.items;
  if (
    !Array.isArray(rawItems) ||
    rawItems.length > 100 ||
    !Number.isSafeInteger(data.totalQuantityCartons) ||
    (data.totalQuantityCartons as number) < 0 ||
    !isNonNegativeNumber(data.totalThb)
  ) {
    throw new Error("Invalid cart response.");
  }

  const items = rawItems.map(parseItem);
  const quantity = items.reduce((total, item) => total + item.quantityCartons, 0);
  const total = items.reduce((sum, item) => sum + item.lineTotalThb, 0);
  if (
    quantity !== data.totalQuantityCartons ||
    Math.abs(total - data.totalThb) > 0.001
  ) {
    throw new Error("Invalid cart response.");
  }

  return {
    items,
    totalQuantityCartons: data.totalQuantityCartons as number,
    totalThb: data.totalThb,
  };
}

export function parseLiffApiError(value: unknown): string | null {
  if (
    !isRecord(value) ||
    !isRecord(value.error) ||
    typeof value.error.code !== "string" ||
    !/^[A-Z0-9_]{1,64}$/.test(value.error.code) ||
    typeof value.error.message !== "string" ||
    value.error.message.length < 1 ||
    value.error.message.length > 500
  ) {
    return null;
  }
  return value.error.message;
}

export function parsePlacedOrderApiResponse(value: unknown): LiffPlacedOrder {
  if (!isRecord(value) || !isRecord(value.data)) {
    throw new Error("Invalid order response.");
  }

  const order = value.data;
  if (
    Object.keys(order).length !== 6 ||
    typeof order.orderId !== "string" ||
    !UUID_PATTERN.test(order.orderId) ||
    typeof order.orderNumber !== "string" ||
    !ORDER_NUMBER_PATTERN.test(order.orderNumber) ||
    order.status !== "confirmed" ||
    order.paymentMethod !== "cod" ||
    !isNonNegativeNumber(order.totalThb) ||
    typeof order.placedAt !== "string"
  ) {
    throw new Error("Invalid order response.");
  }

  const placedAt = new Date(order.placedAt);
  if (
    !Number.isFinite(placedAt.getTime()) ||
    placedAt.toISOString() !== order.placedAt
  ) {
    throw new Error("Invalid order response.");
  }

  return {
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    status: "confirmed",
    paymentMethod: "cod",
    totalThb: order.totalThb,
    placedAt: order.placedAt,
  };
}
