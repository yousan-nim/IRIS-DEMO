import { readLiffRuntimeConfig } from "@/lib/liff/runtime-config.ts";
import { createLiffRuntime } from "@/lib/liff/runtime.ts";
import { handleGetLineShippingAddressRequest } from "@/lib/liff/shipping-address-handler.ts";

export async function GET(request: Request): Promise<Response> {
  try {
    const dependencies = createLiffRuntime(readLiffRuntimeConfig());
    return handleGetLineShippingAddressRequest(request, {
      readSession: dependencies.readSession,
      getShippingAddress: dependencies.getShippingAddress,
    });
  } catch {
    return Response.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "ไม่สามารถเริ่มระบบที่อยู่จัดส่งได้",
        },
      },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
