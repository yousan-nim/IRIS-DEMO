import { authenticatedLineUser } from "./request-session.ts";
import type { LiffShippingAddress } from "./shipping-address.ts";

export type LiffShippingAddressHandlerDependencies = {
  readSession: (token: string) => string;
  getShippingAddress: (
    lineUserId: string,
  ) => Promise<LiffShippingAddress | null>;
};

function apiError(status: number, code: string, message: string): Response {
  return Response.json(
    { error: { code, message } },
    { status, headers: { "cache-control": "no-store" } },
  );
}

export async function handleGetLineShippingAddressRequest(
  request: Request,
  dependencies: LiffShippingAddressHandlerDependencies,
): Promise<Response> {
  const lineUserId = authenticatedLineUser(request, dependencies.readSession);
  if (!lineUserId) {
    return apiError(401, "UNAUTHORIZED", "กรุณาเข้าสู่ระบบผ่าน LINE");
  }

  try {
    const address = await dependencies.getShippingAddress(lineUserId);
    return Response.json(
      { data: { address } },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  } catch {
    return apiError(
      500,
      "ADDRESS_READ_FAILED",
      "ไม่สามารถโหลดที่อยู่จัดส่งได้",
    );
  }
}
