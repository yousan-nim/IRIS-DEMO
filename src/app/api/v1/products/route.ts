import { handleGetProductCatalogRequest } from "@/lib/liff/product-catalog-handler.ts";
import { readLiffRuntimeConfig } from "@/lib/liff/runtime-config.ts";
import { createLiffRuntime } from "@/lib/liff/runtime.ts";

export async function GET(request: Request): Promise<Response> {
  try {
    const dependencies = createLiffRuntime(readLiffRuntimeConfig());
    return handleGetProductCatalogRequest(request, dependencies);
  } catch {
    return Response.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "ไม่สามารถโหลดรายการสินค้าได้",
        },
      },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
