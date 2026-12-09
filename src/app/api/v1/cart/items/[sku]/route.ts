import {
  handleDeleteCartItemRequest,
  handlePatchCartItemRequest,
} from "@/lib/liff/cart-handler.ts";
import { readLiffRuntimeConfig } from "@/lib/liff/runtime-config.ts";
import { createLiffRuntime } from "@/lib/liff/runtime.ts";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ sku: string }>;
};

function internalError(): Response {
  return Response.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "ไม่สามารถแก้ไขตะกร้าได้",
      },
    },
    { status: 500, headers: { "cache-control": "no-store" } },
  );
}

export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  try {
    const { sku } = await context.params;
    const dependencies = createLiffRuntime(readLiffRuntimeConfig());
    return handlePatchCartItemRequest(request, sku, dependencies);
  } catch {
    return internalError();
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  try {
    const { sku } = await context.params;
    const dependencies = createLiffRuntime(readLiffRuntimeConfig());
    return handleDeleteCartItemRequest(request, sku, dependencies);
  } catch {
    return internalError();
  }
}
