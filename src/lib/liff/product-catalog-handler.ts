import type { ProductCatalog } from "./product-catalog.ts";
import { lineSessionCookie } from "./session.ts";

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

function sessionToken(request: Request): string | null {
  const matches = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith(`${lineSessionCookie.name}=`));
  if (matches.length !== 1) {
    return null;
  }

  const raw = matches[0]?.slice(lineSessionCookie.name.length + 1);
  if (!raw) {
    return null;
  }

  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function isAuthenticated(
  request: Request,
  dependencies: ProductCatalogHandlerDependencies,
): boolean {
  const token = sessionToken(request);
  if (!token) {
    return false;
  }

  try {
    return dependencies.readSession(token).length > 0;
  } catch {
    return false;
  }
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
