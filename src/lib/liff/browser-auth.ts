"use client";

import { parseLiffApiError } from "./client-contracts.ts";

export type LiffSdk = typeof import("@line/liff").default;

let initializedLiff: { id: string; promise: Promise<LiffSdk> } | null = null;

async function responseMessage(response: Response): Promise<string | null> {
  try {
    return parseLiffApiError(await response.json());
  } catch {
    return null;
  }
}

export function initializeLiff(liffId: string): Promise<LiffSdk> {
  if (initializedLiff?.id === liffId) {
    return initializedLiff.promise;
  }

  const promise = import("@line/liff")
    .then(async ({ default: liff }) => {
      await liff.init({ liffId, withLoginOnExternalBrowser: true });
      return liff;
    })
    .catch((error: unknown) => {
      initializedLiff = null;
      throw error;
    });
  initializedLiff = { id: liffId, promise };
  return promise;
}

export async function authenticateLiff(liffId: string): Promise<LiffSdk | null> {
  if (!liffId) {
    throw new Error("ยังไม่ได้ตั้งค่า LIFF ID");
  }

  const liff = await initializeLiff(liffId);
  if (!liff.isLoggedIn()) {
    liff.login({ redirectUri: window.location.href });
    return null;
  }

  const idToken = liff.getIDToken();
  if (!idToken) {
    throw new Error("กรุณาอนุญาตสิทธิ์ openid แล้วเปิดใหม่อีกครั้ง");
  }

  const response = await fetch("/api/v1/auth/line", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  if (!response.ok) {
    throw new Error(
      (await responseMessage(response)) ?? "ไม่สามารถเข้าสู่ระบบผ่าน LINE ได้",
    );
  }
  return liff;
}
