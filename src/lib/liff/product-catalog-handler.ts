import type { ProductCatalog } from "./product-catalog.ts";
import { authenticatedLineUser } from "./request-session.ts";

export type ProductCatalogHandlerDependencies = {
  readSession: (token: string) => string;
  listProducts: () => Promise<ProductCatalog>;
};

function apiError(status: number, code: string, message: string): Response {
  return Response.json(
    { error: { code, message } },
    { status, headers: { "cache-control": "no-store" } },
  );
}

function isAuthenticated(
  request: Request,
  dependencies: ProductCatalogHandlerDependencies,
): boolean {
  return authenticatedLineUser(request, dependencies.readSession) !== null;
}

export async function handleGetProductCatalogRequest(
  request: Request,
  dependencies: ProductCatalogHandlerDependencies,
): Promise<Response> {
  if (!isAuthenticated(request, dependencies)) {
    return apiError(401, "UNAUTHORIZED", "กรุณาเข้าสู่ระบบผ่าน LINE");
  }

  try {
    const catalog = await dependencies.listProducts();
    return Response.json(
      { data: catalog },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  } catch {
    return apiError(
      500,
      "PRODUCT_CATALOG_FAILED",
      "ไม่สามารถโหลดรายการสินค้าได้",
    );
  }
}
