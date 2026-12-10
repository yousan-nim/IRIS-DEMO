"use client";

import type { LiffCart } from "./cart.ts";
import {
  parseCartApiResponse,
  parseLiffApiError,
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
