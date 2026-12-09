import { handleGetCartRequest } from "@/lib/liff/cart-handler.ts";
import { readLiffRuntimeConfig } from "@/lib/liff/runtime-config.ts";
import { createLiffRuntime } from "@/lib/liff/runtime.ts";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  try {
    const dependencies = createLiffRuntime(readLiffRuntimeConfig());
    return handleGetCartRequest(request, dependencies);
  } catch {
    return Response.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "ไม่สามารถโหลดตะกร้าได้",
        },
      },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
