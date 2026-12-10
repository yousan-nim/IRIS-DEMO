const DEFAULT_CATEGORY = "อื่น ๆ";
const MAX_PRODUCTS = 100;
const SKU_PATTERN = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;

export type ProductCatalogProduct = {
  sku: string;
  name: string;
  brand: string | null;
  category: string;
  description: string | null;
  packageSize: string | null;
  pricePerCarton: number;
  stockCartons: number;
  isInStock: boolean;
};

export type ProductCategory = {
  name: string;
  productCount: number;
};

export type ProductCatalog = {
  products: ProductCatalogProduct[];
  categories: ProductCategory[];
};

type ProductCatalogResult = {
  data: unknown;
  error: unknown;
};

export type ProductCatalogFetcher = () => PromiseLike<ProductCatalogResult>;

export class ProductCatalogError extends Error {
  constructor() {
    super("Unable to load the product catalog.");
    this.name = "ProductCatalogError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readRequiredString(
  value: unknown,
  maximumLength: number,
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim();
  if (normalized.length === 0 || normalized.length > maximumLength) {
    return null;
  }

  return normalized;
}

function readOptionalString(
  value: unknown,
  maximumLength: number,
): string | null | undefined {
  if (value === null) {
    return null;
  }

  return readRequiredString(value, maximumLength) ?? undefined;
}

function readCategory(value: unknown): string | null {
  if (value === null) {
    return DEFAULT_CATEGORY;
  }
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim();
  if (normalized.length === 0) {
    return DEFAULT_CATEGORY;
  }
  return normalized.length <= 120 ? normalized : null;
}

function parseProduct(value: unknown): ProductCatalogProduct | null {
  if (!isRecord(value) || value.is_active !== true) {
    return null;
  }

  const sku = readRequiredString(value.sku, 64);
  const name = readRequiredString(value.name, 300);
  const brand = readOptionalString(value.brand, 120);
  const category = readCategory(value.category);
  const description = readOptionalString(value.description, 2_000);
  const packageSize = readOptionalString(value.package_size, 200);
  const price = value.price_per_carton;
  const stock = value.stock_cartons;

  if (
    sku === null ||
    !SKU_PATTERN.test(sku) ||
    name === null ||
    brand === undefined ||
    category === null ||
    description === undefined ||
    packageSize === undefined ||
    typeof price !== "number" ||
    !Number.isFinite(price) ||
    price < 0 ||
    typeof stock !== "number" ||
    !Number.isSafeInteger(stock) ||
    stock < 0
  ) {
    return null;
  }

  return {
    sku,
    name,
    brand,
    category,
    description,
    packageSize,
    pricePerCarton: price,
    stockCartons: stock,
    isInStock: stock > 0,
  };
}

function compareThaiText(left: string, right: string): number {
  return left.localeCompare(right, "th");
}

export async function getProductCatalog(
  fetcher: ProductCatalogFetcher,
): Promise<ProductCatalog> {
  try {
    const result = await fetcher();

    if (
      result.error !== null ||
      !Array.isArray(result.data) ||
      result.data.length > MAX_PRODUCTS
    ) {
      throw new ProductCatalogError();
    }

    const products = result.data.map(parseProduct);
    if (products.some((product) => product === null)) {
      throw new ProductCatalogError();
    }

    const validProducts = products as ProductCatalogProduct[];
    validProducts.sort(
      (left, right) =>
        compareThaiText(left.category, right.category) ||
        compareThaiText(left.name, right.name) ||
        left.sku.localeCompare(right.sku),
    );

    const productCounts = new Map<string, number>();
    for (const product of validProducts) {
      productCounts.set(
        product.category,
        (productCounts.get(product.category) ?? 0) + 1,
      );
    }

    const categories = [...productCounts.entries()]
      .map(([name, productCount]) => ({ name, productCount }))
      .sort((left, right) => compareThaiText(left.name, right.name));

    return { products: validProducts, categories };
  } catch (error) {
    if (error instanceof ProductCatalogError) {
      throw error;
    }

    throw new ProductCatalogError();
  }
}
