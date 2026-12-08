import type { RpcInvoker } from "../product-qa/search-products.ts";

const LINE_USER_ID_PATTERN = /^U[0-9a-f]{32}$/;
const SKU_PATTERN = /^IRIS-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class LineCartError extends Error {
  constructor() {
    super("LINE cart update failed.");
    this.name = "LineCartError";
  }
}

export type AddToCartCommand = {
  sku: string;
  quantityCartons: 1;
};

export type LineCartResult =
  | {
      outcome: "ADDED";
      cartId: string;
      sku: string;
      productName: string;
      itemQuantityCartons: number;
      cartQuantityCartons: number;
      cartTotalThb: number;
    }
  | {
      outcome: "PRODUCT_UNAVAILABLE";
      sku: string;
    }
  | {
      outcome: "INSUFFICIENT_STOCK";
      sku: string;
      productName: string;
    };

export type AddLineCartItemInput = {
  webhookEventId: string;
  lineUserId: string;
  sku: string;
  quantityCartons: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSku(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 64 &&
    SKU_PATTERN.test(value)
  );
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}

function mapResultRow(value: unknown): LineCartResult {
  if (!isRecord(value) || !isSku(value.sku)) {
    throw new LineCartError();
  }

  if (value.outcome === "PRODUCT_UNAVAILABLE") {
    return { outcome: value.outcome, sku: value.sku };
  }

  if (value.outcome === "INSUFFICIENT_STOCK") {
    if (typeof value.product_name !== "string" || value.product_name.length === 0) {
      throw new LineCartError();
    }
    return {
      outcome: value.outcome,
      sku: value.sku,
      productName: value.product_name,
    };
  }

  if (
    value.outcome !== "ADDED" ||
    typeof value.cart_id !== "string" ||
    !UUID_PATTERN.test(value.cart_id) ||
    typeof value.product_name !== "string" ||
    value.product_name.length === 0 ||
    !isPositiveInteger(value.item_quantity_cartons) ||
    !isPositiveInteger(value.cart_quantity_cartons) ||
    typeof value.cart_total_thb !== "number" ||
    !Number.isFinite(value.cart_total_thb) ||
    value.cart_total_thb < 0
  ) {
    throw new LineCartError();
  }

  return {
    outcome: value.outcome,
    cartId: value.cart_id,
    sku: value.sku,
    productName: value.product_name,
    itemQuantityCartons: value.item_quantity_cartons,
    cartQuantityCartons: value.cart_quantity_cartons,
    cartTotalThb: value.cart_total_thb,
  };
}

export function parseAddToCartCommand(question: string): AddToCartCommand | null {
  const match = /^ใส่ตะกร้า (IRIS-[A-Z0-9]+(?:-[A-Z0-9]+)*)$/iu.exec(
    question.trim(),
  );
  if (!match?.[1]) {
    return null;
  }

  const sku = match[1].toUpperCase();
  if (!isSku(sku)) {
    return null;
  }

  return { sku, quantityCartons: 1 };
}

export async function addLineCartItem(
  rpc: RpcInvoker,
  input: AddLineCartItemInput,
): Promise<LineCartResult> {
  if (
    typeof input.webhookEventId !== "string" ||
    input.webhookEventId.length < 1 ||
    input.webhookEventId.length > 64 ||
    !LINE_USER_ID_PATTERN.test(input.lineUserId) ||
    !isSku(input.sku) ||
    !Number.isSafeInteger(input.quantityCartons) ||
    input.quantityCartons < 1 ||
    input.quantityCartons > 99
  ) {
    throw new LineCartError();
  }

  let result: Awaited<ReturnType<RpcInvoker>>;
  try {
    result = await rpc("add_line_cart_item_once", {
      p_webhook_event_id: input.webhookEventId,
      p_line_user_id: input.lineUserId,
      p_sku: input.sku,
      p_quantity_cartons: input.quantityCartons,
    });
  } catch {
    throw new LineCartError();
  }

  if (result.error || !Array.isArray(result.data) || result.data.length !== 1) {
    throw new LineCartError();
  }

  return mapResultRow(result.data[0]);
}
