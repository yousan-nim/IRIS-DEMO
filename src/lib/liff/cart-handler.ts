import type {
  LiffCart,
  LiffCartMutationResult,
} from "./cart.ts";
import { lineSessionCookie } from "./session.ts";

const SKU_PATTERN = /^IRIS-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const MAX_PATCH_BODY_BYTES = 1_024;

export type LiffCartHandlerDependencies = {
  readSession: (token: string) => string;
  getCart: (lineUserId: string) => Promise<LiffCart>;
  setQuantity: (input: {
    lineUserId: string;
    sku: string;
    quantityCartons: number;
  }) => Promise<LiffCartMutationResult>;
};

function apiError(status: number, code: string, message: string): Response {
  return Response.json(
    { error: { code, message } },
    { status, headers: { "cache-control": "no-store" } },
  );
}

function cartResponse(cart: LiffCart): Response {
  return Response.json(
    { data: cart },
    { status: 200, headers: { "cache-control": "no-store" } },
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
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

function authenticatedUser(
  request: Request,
  dependencies: LiffCartHandlerDependencies,
): string | null {
  const token = sessionToken(request);
  if (!token) {
    return null;
  }
  try {
    return dependencies.readSession(token);
  } catch {
    return null;
  }
}

function normalizedSku(value: string): string | null {
  const sku = value.toUpperCase();
  return sku.length <= 64 && SKU_PATTERN.test(sku) ? sku : null;
}

async function readQuantity(request: Request): Promise<number | null> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return null;
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_PATCH_BODY_BYTES) {
    return null;
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return null;
  }
  if (new TextEncoder().encode(text).byteLength > MAX_PATCH_BODY_BYTES) {
    return null;
  }

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }

  if (
    !isRecord(value) ||
    Object.keys(value).length !== 1 ||
    !Number.isSafeInteger(value.quantityCartons) ||
    (value.quantityCartons as number) < 1 ||
    (value.quantityCartons as number) > 999
  ) {
    return null;
  }
  return value.quantityCartons as number;
}

async function refreshedCart(
  lineUserId: string,
  dependencies: LiffCartHandlerDependencies,
): Promise<Response> {
  try {
    return cartResponse(await dependencies.getCart(lineUserId));
  } catch {
    return apiError(500, "CART_READ_FAILED", "ไม่สามารถโหลดตะกร้าได้");
  }
}

function mutationError(result: LiffCartMutationResult): Response | null {
  if (result.outcome === "NOT_FOUND") {
    return apiError(404, "CART_ITEM_NOT_FOUND", "ไม่พบสินค้านี้ในตะกร้า");
  }
  if (result.outcome === "PRODUCT_UNAVAILABLE") {
    return apiError(409, "PRODUCT_UNAVAILABLE", "สินค้านี้ปิดขายแล้ว");
  }
  if (result.outcome === "INSUFFICIENT_STOCK") {
    return apiError(409, "INSUFFICIENT_STOCK", "สินค้าในสต็อกไม่เพียงพอ");
  }
  return null;
}

export async function handleGetCartRequest(
  request: Request,
  dependencies: LiffCartHandlerDependencies,
): Promise<Response> {
  const lineUserId = authenticatedUser(request, dependencies);
  if (!lineUserId) {
    return apiError(401, "UNAUTHORIZED", "กรุณาเข้าสู่ระบบผ่าน LINE");
  }
  return refreshedCart(lineUserId, dependencies);
}

export async function handlePatchCartItemRequest(
  request: Request,
  rawSku: string,
  dependencies: LiffCartHandlerDependencies,
): Promise<Response> {
  if (!isSameOrigin(request)) {
    return apiError(403, "FORBIDDEN", "ไม่อนุญาตให้แก้ไขตะกร้าจากเว็บไซต์นี้");
  }

  const lineUserId = authenticatedUser(request, dependencies);
  if (!lineUserId) {
    return apiError(401, "UNAUTHORIZED", "กรุณาเข้าสู่ระบบผ่าน LINE");
  }

  const sku = normalizedSku(rawSku);
  const quantityCartons = await readQuantity(request);
  if (!sku || quantityCartons === null) {
    return apiError(400, "INVALID_REQUEST", "ข้อมูลสินค้าไม่ถูกต้อง");
  }

  let result: LiffCartMutationResult;
  try {
    result = await dependencies.setQuantity({ lineUserId, sku, quantityCartons });
  } catch {
    return apiError(500, "CART_UPDATE_FAILED", "ไม่สามารถแก้ไขตะกร้าได้");
  }

  const error = mutationError(result);
  return error ?? refreshedCart(lineUserId, dependencies);
}

export async function handleDeleteCartItemRequest(
  request: Request,
  rawSku: string,
  dependencies: LiffCartHandlerDependencies,
): Promise<Response> {
  if (!isSameOrigin(request)) {
    return apiError(403, "FORBIDDEN", "ไม่อนุญาตให้แก้ไขตะกร้าจากเว็บไซต์นี้");
  }

  const lineUserId = authenticatedUser(request, dependencies);
  if (!lineUserId) {
    return apiError(401, "UNAUTHORIZED", "กรุณาเข้าสู่ระบบผ่าน LINE");
  }

  const sku = normalizedSku(rawSku);
  if (!sku) {
    return apiError(400, "INVALID_REQUEST", "ข้อมูลสินค้าไม่ถูกต้อง");
  }

  let result: LiffCartMutationResult;
  try {
    result = await dependencies.setQuantity({
      lineUserId,
      sku,
      quantityCartons: 0,
    });
  } catch {
    return apiError(500, "CART_UPDATE_FAILED", "ไม่สามารถแก้ไขตะกร้าได้");
  }

  if (
    result.outcome === "PRODUCT_UNAVAILABLE" ||
    result.outcome === "INSUFFICIENT_STOCK"
  ) {
    return apiError(500, "CART_UPDATE_FAILED", "ไม่สามารถแก้ไขตะกร้าได้");
  }
  return refreshedCart(lineUserId, dependencies);
}
