"use client";

import type { LiffCart } from "./cart.ts";
import type { LiffCheckoutInput, LiffPlacedOrder } from "./checkout.ts";
import type { ProductCatalog } from "./product-catalog.ts";
import type { LiffShippingAddress } from "./shipping-address.ts";
import {
  parseCartApiResponse,
  parseLiffApiError,
  parsePlacedOrderApiResponse,
  parseProductCatalogApiResponse,
  parseShippingAddressApiResponse,
} from "./client-contracts.ts";

export async function responseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function publicApiError(
  response: Response,
  fallback: string,
): Promise<Error> {
  const message = parseLiffApiError(await responseJson(response));
  return new Error(message ?? fallback);
}

export async function loadLiffCart(): Promise<LiffCart> {
  const response = await fetch("/api/v1/cart", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) {
    throw await publicApiError(response, "ไม่สามารถโหลดตะกร้าได้");
  }
  return parseCartApiResponse(await responseJson(response));
}

export async function loadLiffShippingAddress(): Promise<LiffShippingAddress | null> {
  const response = await fetch("/api/v1/shipping-address", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) {
    throw await publicApiError(response, "ไม่สามารถโหลดที่อยู่จัดส่งได้");
  }
  return parseShippingAddressApiResponse(await responseJson(response));
}

export async function loadLiffProductCatalog(): Promise<ProductCatalog> {
  const response = await fetch("/api/v1/products", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) {
    throw await publicApiError(response, "ไม่สามารถโหลดรายการสินค้าได้");
  }
  return parseProductCatalogApiResponse(await responseJson(response));
}

export async function submitLiffCheckout(
  checkout: LiffCheckoutInput,
): Promise<LiffPlacedOrder> {
  const response = await fetch("/api/v1/orders", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(checkout),
  });
  if (!response.ok) {
    throw await publicApiError(response, "ไม่สามารถสร้างคำสั่งซื้อได้");
  }
  return parsePlacedOrderApiResponse(await responseJson(response));
}
