import type { RpcInvoker } from "../product-qa/search-products.ts";

const LINE_USER_ID_PATTERN = /^U[0-9a-f]{32}$/;
const SKU_PATTERN = /^IRIS-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type LiffCartItem = {
  sku: string;
  name: string;
  packageSize: string | null;
  unitPriceThb: number;
  quantityCartons: number;
  stockCartons: number;
  isAvailable: boolean;
  lineTotalThb: number;
};

export type LiffCart = {
  items: LiffCartItem[];
  totalQuantityCartons: number;
  totalThb: number;
};

export type LiffCartMutationResult =
  | {
      outcome: "UPDATED" | "REMOVED";
      itemQuantityCartons: number | null;
      cartQuantityCartons: number;
      cartTotalThb: number;
    }
  | {
      outcome: "NOT_FOUND" | "PRODUCT_UNAVAILABLE" | "INSUFFICIENT_STOCK";
    };

export class LiffCartError extends Error {
  constructor() {
    super("LIFF cart operation failed.");
    this.name = "LiffCartError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLineUserId(value: string): boolean {
  return LINE_USER_ID_PATTERN.test(value);
}

function isSku(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 64 &&
    SKU_PATTERN.test(value)
  );
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function mapCartItem(value: unknown): LiffCartItem {
  if (
    !isRecord(value) ||
    !isSku(value.sku) ||
    typeof value.product_name !== "string" ||
    value.product_name.length < 1 ||
    !(value.package_size === null || typeof value.package_size === "string") ||
    !isNonNegativeNumber(value.unit_price_thb) ||
    !Number.isSafeInteger(value.quantity_cartons) ||
    (value.quantity_cartons as number) < 1 ||
    !Number.isSafeInteger(value.stock_cartons) ||
    (value.stock_cartons as number) < 0 ||
    typeof value.is_available !== "boolean" ||
    !isNonNegativeNumber(value.line_total_thb)
  ) {
    throw new LiffCartError();
  }

  return {
    sku: value.sku,
    name: value.product_name,
    packageSize: value.package_size,
    unitPriceThb: value.unit_price_thb,
    quantityCartons: value.quantity_cartons as number,
    stockCartons: value.stock_cartons as number,
    isAvailable: value.is_available,
    lineTotalThb: value.line_total_thb,
  };
}

async function invoke(
  rpc: RpcInvoker,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  try {
    const result = await rpc(name, args);
    if (result.error) {
      throw new LiffCartError();
    }
    return result.data;
  } catch (error) {
    if (error instanceof LiffCartError) {
      throw error;
    }
    throw new LiffCartError();
  }
}

export async function ensureLineAccount(
  rpc: RpcInvoker,
  lineUserId: string,
): Promise<string> {
  if (!isLineUserId(lineUserId)) {
    throw new LiffCartError();
  }

  const data = await invoke(rpc, "ensure_line_account", {
    p_line_user_id: lineUserId,
  });
  if (typeof data !== "string" || !UUID_PATTERN.test(data)) {
    throw new LiffCartError();
  }
  return data;
}

export async function getLineCart(
  rpc: RpcInvoker,
  lineUserId: string,
): Promise<LiffCart> {
  if (!isLineUserId(lineUserId)) {
    throw new LiffCartError();
  }

  const data = await invoke(rpc, "get_line_cart", {
    p_line_user_id: lineUserId,
  });
  if (!Array.isArray(data) || data.length > 100) {
    throw new LiffCartError();
  }

  const items = data.map(mapCartItem);
  return {
    items,
    totalQuantityCartons: items.reduce(
      (total, item) => total + item.quantityCartons,
      0,
    ),
    totalThb: items.reduce((total, item) => total + item.lineTotalThb, 0),
  };
}

export async function setLineCartItemQuantity(
  rpc: RpcInvoker,
  input: { lineUserId: string; sku: string; quantityCartons: number },
): Promise<LiffCartMutationResult> {
  if (
    !isLineUserId(input.lineUserId) ||
    !isSku(input.sku) ||
    !Number.isSafeInteger(input.quantityCartons) ||
    input.quantityCartons < 0 ||
    input.quantityCartons > 999
  ) {
    throw new LiffCartError();
  }

  const data = await invoke(rpc, "set_line_cart_item_quantity", {
    p_line_user_id: input.lineUserId,
    p_sku: input.sku,
    p_quantity_cartons: input.quantityCartons,
  });
  if (!Array.isArray(data) || data.length !== 1 || !isRecord(data[0])) {
    throw new LiffCartError();
  }

  const row = data[0];
  if (
    row.outcome === "NOT_FOUND" ||
    row.outcome === "PRODUCT_UNAVAILABLE" ||
    row.outcome === "INSUFFICIENT_STOCK"
  ) {
    return { outcome: row.outcome };
  }

  if (
    !(row.outcome === "UPDATED" || row.outcome === "REMOVED") ||
    !(row.item_quantity_cartons === null ||
      (Number.isSafeInteger(row.item_quantity_cartons) &&
        (row.item_quantity_cartons as number) > 0)) ||
    !Number.isSafeInteger(row.cart_quantity_cartons) ||
    (row.cart_quantity_cartons as number) < 0 ||
    !isNonNegativeNumber(row.cart_total_thb)
  ) {
    throw new LiffCartError();
  }

  return {
    outcome: row.outcome,
    itemQuantityCartons: row.item_quantity_cartons as number | null,
    cartQuantityCartons: row.cart_quantity_cartons as number,
    cartTotalThb: row.cart_total_thb,
  };
}
