import type { ProductCatalogProduct } from "./product-catalog.ts";

export function filterCatalogProducts(
  products: ProductCatalogProduct[],
  selectedCategory: string | null,
): ProductCatalogProduct[] {
  if (selectedCategory === null) {
    return products;
  }

  return products.filter(
    (product) => product.category === selectedCategory,
  );
}
