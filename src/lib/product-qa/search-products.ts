import type { SearchProductsInput } from "./contracts.ts";

export class ProductSearchError extends Error {
  constructor() {
    super("Product search failed.");
    this.name = "ProductSearchError";
  }
}

export type Product = {
  id: number;
  sku: string;
  name: string;
  brand: string | null;
  category: string | null;
  description: string | null;
  packageSize: string | null;
  unitsPerCarton: number | null;
  ingredients: string | null;
  allergenInformation: string | null;
  storageInstructions: string | null;
  countryOfOrigin: string | null;
  pricePerCarton: number;
  stockCartons: number;
  stockCheckedAt: string;
};

type RpcResult = { data: unknown; error: unknown };
export type RpcInvoker = (
  name: string,
  args: Record<string, unknown>,
) => PromiseLike<RpcResult>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function mapProductRow(value: unknown): Product {
  if (
    !isRecord(value) ||
    !Number.isSafeInteger(value.id) ||
    typeof value.sku !== "string" ||
    typeof value.name !== "string" ||
    !nullableString(value.brand) ||
    !nullableString(value.category) ||
    !nullableString(value.description) ||
    !nullableString(value.package_size) ||
    !(value.units_per_carton === null || Number.isInteger(value.units_per_carton)) ||
    !nullableString(value.ingredients) ||
    !nullableString(value.allergen_information) ||
    !nullableString(value.storage_instructions) ||
    !nullableString(value.country_of_origin) ||
    typeof value.price_per_carton !== "number" ||
    !Number.isFinite(value.price_per_carton) ||
    !Number.isInteger(value.stock_cartons) ||
    typeof value.stock_checked_at !== "string"
  ) {
    throw new ProductSearchError();
  }

  return {
    id: value.id as number,
    sku: value.sku,
    name: value.name,
    brand: value.brand,
    category: value.category,
    description: value.description,
    packageSize: value.package_size,
    unitsPerCarton: value.units_per_carton as number | null,
    ingredients: value.ingredients,
    allergenInformation: value.allergen_information,
    storageInstructions: value.storage_instructions,
    countryOfOrigin: value.country_of_origin,
    pricePerCarton: value.price_per_carton,
    stockCartons: value.stock_cartons as number,
    stockCheckedAt: value.stock_checked_at,
  };
}

export async function searchProducts(
  rpc: RpcInvoker,
  input: SearchProductsInput,
): Promise<Product[]> {
  const { data, error } = await rpc("search_products", {
    p_query: input.query,
    p_max_price_thb: input.maxPriceThb,
    p_in_stock_only: input.inStockOnly,
    p_limit: input.limit,
  });

  if (error || !Array.isArray(data)) {
    throw new ProductSearchError();
  }

  return data.map(mapProductRow);
}
