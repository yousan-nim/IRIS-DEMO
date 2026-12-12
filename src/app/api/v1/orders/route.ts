import { handleCreateLineOrderRequest } from "@/lib/liff/checkout-handler.ts";
import { readLiffRuntimeConfig } from "@/lib/liff/runtime-config.ts";
import { createLiffRuntime } from "@/lib/liff/runtime.ts";
import { createRateLimiter } from "@/lib/product-qa/rate-limit.ts";

const checkoutRateLimiter = createRateLimiter({ limit: 5, windowMs: 60_000 });

export async function POST(request: Request): Promise<Response> {
  try {
    const dependencies = createLiffRuntime(readLiffRuntimeConfig());
    return handleCreateLineOrderRequest(request, {
      readSession: dependencies.readSession,
      allowRequest: (lineUserId) => checkoutRateLimiter.consume(lineUserId),
      createOrder: dependencies.createOrder,
      saveShippingAddress: dependencies.saveShippingAddress,
    });
  } catch {
    return Response.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "ไม่สามารถเริ่มระบบคำสั่งซื้อได้",
        },
      },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
