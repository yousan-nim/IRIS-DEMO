import type OpenAI from "openai";
import { isProductImagePath } from "../../../../lib/products/image-path.ts";
import type { RpcInvoker } from "../../../../lib/supabase/rpc.ts";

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
  imagePath: string | null;
  isActive: boolean;
};

export type SearchProductsInput = {
  query: string | null;
  maxPriceThb: number | null;
  inStockOnly: boolean;
  limit: number;
};

export class ProductSearchError extends Error {
  constructor() {
    super("Product search failed.");
    this.name = "ProductSearchError";
  }
}

export class ToolArgumentsError extends Error {
  constructor() {
    super("Invalid search_products arguments.");
    this.name = "ToolArgumentsError";
  }
}

const definition: OpenAI.Responses.FunctionTool = {
  type: "function",
  name: "search_products",
  description:
    "ค้นสินค้าที่เปิดขายอยู่ พร้อมรายละเอียด ราคา และสต็อกล่าสุด ใช้ null เมื่อไม่ต้องกรองข้อความหรือราคา",
  strict: true,
  parameters: {
    type: "object",
    properties: {
      query: {
        type: ["string", "null"],
        maxLength: 100,
        description:
          "คำค้นชื่อ SKU แบรนด์ หมวดหมู่ หรือรายละเอียดสินค้า หรือ null เพื่อดูทุกสินค้า",
      },
      maxPriceThb: {
        type: ["number", "null"],
        minimum: 0,
        description:
          "ราคาสูงสุดต่อกล่อง/ลังเป็นบาท หรือ null เมื่อไม่จำกัดราคา",
      },
      inStockOnly: {
        type: "boolean",
        description: "true เมื่อต้องการเฉพาะสินค้าที่สต็อกมากกว่าศูนย์",
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 10,
        description: "จำนวนผลลัพธ์สูงสุด",
      },
    },
    required: ["query", "maxPriceThb", "inStockOnly", "limit"],
    additionalProperties: false,
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(
  value: Record<string, unknown>,
  expected: string[],
): boolean {
  const actual = Object.keys(value).sort();
  return (
    actual.length === expected.length &&
    actual.every((key, index) => key === expected[index])
  );
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

export function parseSearchProductsInput(
  value: unknown,
): SearchProductsInput {
  const keys = ["inStockOnly", "limit", "maxPriceThb", "query"];
  if (!isRecord(value) || !hasExactKeys(value, keys)) {
    throw new ToolArgumentsError();
  }

  if (value.query !== null && typeof value.query !== "string") {
    throw new ToolArgumentsError();
  }
  const query =
    typeof value.query === "string" ? value.query.trim() || null : null;
  if (query !== null && query.length > 100) {
    throw new ToolArgumentsError();
  }

  if (
    value.maxPriceThb !== null &&
    (typeof value.maxPriceThb !== "number" ||
      !Number.isFinite(value.maxPriceThb) ||
      value.maxPriceThb < 0)
  ) {
    throw new ToolArgumentsError();
  }
  if (typeof value.inStockOnly !== "boolean") {
    throw new ToolArgumentsError();
  }
  if (
    !Number.isInteger(value.limit) ||
    (value.limit as number) < 1 ||
    (value.limit as number) > 10
  ) {
    throw new ToolArgumentsError();
  }

  return {
    query,
    maxPriceThb: value.maxPriceThb as number | null,
    inStockOnly: value.inStockOnly,
    limit: value.limit as number,
  };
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
    !(value.units_per_carton === null ||
      Number.isInteger(value.units_per_carton)) ||
    !nullableString(value.ingredients) ||
    !nullableString(value.allergen_information) ||
    !nullableString(value.storage_instructions) ||
    !nullableString(value.country_of_origin) ||
    typeof value.price_per_carton !== "number" ||
    !Number.isFinite(value.price_per_carton) ||
    !Number.isInteger(value.stock_cartons) ||
    typeof value.stock_checked_at !== "string" ||
    !(value.image_path === null || isProductImagePath(value.image_path)) ||
    value.is_active !== true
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
    imagePath: value.image_path,
    isActive: value.is_active,
  };
}

async function searchProducts(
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

export function createSearchProductsTool(rpc: RpcInvoker) {
  return {
    definition,
    async execute(argumentsJson: string): Promise<Product[]> {
      let input: SearchProductsInput;
      try {
        input = parseSearchProductsInput(JSON.parse(argumentsJson) as unknown);
      } catch (error) {
        if (error instanceof SyntaxError || error instanceof ToolArgumentsError) {
          throw new ToolArgumentsError();
        }
        throw error;
      }
      return searchProducts(rpc, input);
    },
  };
}
