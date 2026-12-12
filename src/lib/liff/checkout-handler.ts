import type {
  LiffCheckoutInput,
  LiffCheckoutResult,
} from "./checkout.ts";
import { authenticatedLineUser } from "./request-session.ts";
import type { LiffShippingAddress } from "./shipping-address.ts";

const MAX_CHECKOUT_BODY_BYTES = 8 * 1_024;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE_PATTERN = /^[0-9+() -]{8,32}$/;
const POSTAL_CODE_PATTERN = /^[0-9]{5}$/;
const CHECKOUT_FIELDS = new Set([
  "requestId",
  "recipientName",
  "phone",
  "addressLine1",
  "addressLine2",
  "subdistrict",
  "district",
  "province",
  "postalCode",
  "notes",
]);

export type LiffCheckoutHandlerDependencies = {
  readSession: (token: string) => string;
  allowRequest: (lineUserId: string) => boolean;
  createOrder: (
    lineUserId: string,
    input: LiffCheckoutInput,
  ) => Promise<LiffCheckoutResult>;
  saveShippingAddress: (
    lineUserId: string,
    address: LiffShippingAddress,
  ) => Promise<LiffShippingAddress>;
};

function apiError(status: number, code: string, message: string): Response {
  return Response.json(
    { error: { code, message } },
    { status, headers: { "cache-control": "no-store" } },
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

function authenticatedUser(
  request: Request,
  dependencies: LiffCheckoutHandlerDependencies,
): string | null {
  return authenticatedLineUser(request, dependencies.readSession);
}

function requiredText(value: unknown, maximum: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const text = value.trim();
  return text.length >= 1 && text.length <= maximum ? text : null;
}

function optionalText(value: unknown, maximum: number): string | null | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const text = value.trim();
  if (text.length > maximum) {
    return undefined;
  }
  return text || null;
}

function parseCheckout(value: unknown): LiffCheckoutInput | null {
  if (!isRecord(value)) {
    return null;
  }
  const keys = Object.keys(value);
  if (
    keys.length !== CHECKOUT_FIELDS.size ||
    keys.some((key) => !CHECKOUT_FIELDS.has(key))
  ) {
    return null;
  }

  const recipientName = requiredText(value.recipientName, 120);
  const phone = requiredText(value.phone, 32);
  const addressLine1 = requiredText(value.addressLine1, 250);
  const addressLine2 = optionalText(value.addressLine2, 250);
  const subdistrict = requiredText(value.subdistrict, 120);
  const district = requiredText(value.district, 120);
  const province = requiredText(value.province, 120);
  const postalCode = requiredText(value.postalCode, 5);
  const notes = optionalText(value.notes, 500);

  if (
    typeof value.requestId !== "string" ||
    !UUID_PATTERN.test(value.requestId) ||
    !recipientName ||
    !phone ||
    !PHONE_PATTERN.test(phone) ||
    !addressLine1 ||
    addressLine2 === undefined ||
    !subdistrict ||
    !district ||
    !province ||
    !postalCode ||
    !POSTAL_CODE_PATTERN.test(postalCode) ||
    notes === undefined
  ) {
    return null;
  }

  return {
    requestId: value.requestId,
    recipientName,
    phone,
    addressLine1,
    addressLine2,
    subdistrict,
    district,
    province,
    postalCode,
    notes,
  };
}

async function readCheckout(request: Request): Promise<LiffCheckoutInput | null> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return null;
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_CHECKOUT_BODY_BYTES) {
    return null;
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return null;
  }
  if (new TextEncoder().encode(text).byteLength > MAX_CHECKOUT_BODY_BYTES) {
    return null;
  }

  try {
    return parseCheckout(JSON.parse(text));
  } catch {
    return null;
  }
}

function conflict(result: LiffCheckoutResult): Response | null {
  if (result.outcome === "EMPTY_CART") {
    return apiError(409, "EMPTY_CART", "ไม่มีสินค้าในตะกร้า");
  }
  if (result.outcome === "PRODUCT_UNAVAILABLE") {
    return apiError(409, "PRODUCT_UNAVAILABLE", "มีสินค้าที่ปิดขายแล้ว กรุณาตรวจสอบตะกร้า");
  }
  if (result.outcome === "INSUFFICIENT_STOCK") {
    return apiError(409, "INSUFFICIENT_STOCK", "สินค้าในสต็อกไม่เพียงพอ กรุณาตรวจสอบตะกร้า");
  }
  return null;
}

export async function handleCreateLineOrderRequest(
  request: Request,
  dependencies: LiffCheckoutHandlerDependencies,
): Promise<Response> {
  if (!isSameOrigin(request)) {
    return apiError(403, "FORBIDDEN", "ไม่อนุญาตให้สร้างคำสั่งซื้อจากเว็บไซต์นี้");
  }

  const lineUserId = authenticatedUser(request, dependencies);
  if (!lineUserId) {
    return apiError(401, "UNAUTHORIZED", "กรุณาเข้าสู่ระบบผ่าน LINE");
  }

  if (!dependencies.allowRequest(lineUserId)) {
    return apiError(429, "RATE_LIMITED", "กรุณารอสักครู่ก่อนยืนยันคำสั่งซื้ออีกครั้ง");
  }

  const checkout = await readCheckout(request);
  if (!checkout) {
    return apiError(400, "INVALID_REQUEST", "ข้อมูลจัดส่งไม่ถูกต้อง");
  }

  let result: LiffCheckoutResult;
  try {
    result = await dependencies.createOrder(lineUserId, checkout);
  } catch {
    return apiError(500, "ORDER_CREATE_FAILED", "ไม่สามารถสร้างคำสั่งซื้อได้");
  }

  const error = conflict(result);
  if (error) {
    return error;
  }
  if (result.outcome !== "CREATED") {
    return apiError(500, "ORDER_CREATE_FAILED", "ไม่สามารถสร้างคำสั่งซื้อได้");
  }

  try {
    await dependencies.saveShippingAddress(lineUserId, {
      recipientName: checkout.recipientName,
      phone: checkout.phone,
      addressLine1: checkout.addressLine1,
      addressLine2: checkout.addressLine2,
      subdistrict: checkout.subdistrict,
      district: checkout.district,
      province: checkout.province,
      postalCode: checkout.postalCode,
    });
  } catch {
    return apiError(
      500,
      "ADDRESS_SYNC_FAILED",
      "สร้างออเดอร์แล้ว แต่ยังบันทึกที่อยู่ล่าสุดไม่สำเร็จ กรุณาลองอีกครั้ง",
    );
  }

  return Response.json(
    { data: result.order },
    { status: 201, headers: { "cache-control": "no-store" } },
  );
}
