"use client";

import { useCallback, useEffect, useState } from "react";
import type { LiffCart } from "@/lib/liff/cart.ts";
import {
  loadLiffCart,
  publicApiError,
  responseJson,
} from "@/lib/liff/browser-api.ts";
import {
  authenticateLiff,
  initializeLiff,
} from "@/lib/liff/browser-auth.ts";
import { parseCartApiResponse } from "@/lib/liff/client-contracts.ts";
import { CartView } from "./cart-view.tsx";

type CartClientProps = {
  liffId: string;
};

export function CartClient({ liffId }: CartClientProps) {
  const [cart, setCart] = useState<LiffCart | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingSku, setPendingSku] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;

    async function start() {
      setCart(null);
      setError(null);
      setNotice(null);
      if (!liffId) {
        setError("ยังไม่ได้ตั้งค่า LIFF ID สำหรับตะกร้า");
        return;
      }

      try {
        const liff = await authenticateLiff(liffId);
        if (!liff) {
          return;
        }
        const nextCart = await loadLiffCart();
        if (active) {
          setCart(nextCart);
        }
      } catch (reason) {
        if (active) {
          setError(
            reason instanceof Error
              ? reason.message
              : "ไม่สามารถเปิดตะกร้าได้ กรุณาลองใหม่อีกครั้ง",
          );
        }
      }
    }

    void start();
    return () => {
      active = false;
    };
  }, [attempt, liffId]);

  const mutate = useCallback(
    async (sku: string, method: "PATCH" | "DELETE", quantityCartons?: number) => {
      if (pendingSku) {
        return;
      }
      setPendingSku(sku);
      setNotice(null);
      try {
        const response = await fetch(`/api/v1/cart/items/${encodeURIComponent(sku)}`, {
          method,
          credentials: "same-origin",
          headers: method === "PATCH" ? { "content-type": "application/json" } : undefined,
          body: method === "PATCH" ? JSON.stringify({ quantityCartons }) : undefined,
        });
        if (!response.ok) {
          throw await publicApiError(response, "ไม่สามารถแก้ไขตะกร้าได้");
        }
        setCart(parseCartApiResponse(await responseJson(response)));
        setNotice(method === "DELETE" ? "ลบสินค้าออกจากตะกร้าแล้ว" : "อัปเดตจำนวนแล้ว");
      } catch (reason) {
        setNotice(
          reason instanceof Error ? reason.message : "ไม่สามารถแก้ไขตะกร้าได้",
        );
      } finally {
        setPendingSku(null);
      }
    },
    [pendingSku],
  );

  const closeCart = useCallback(async () => {
    try {
      const liff = await initializeLiff(liffId);
      if (liff.isInClient()) {
        liff.closeWindow();
        return;
      }
    } catch {
      // Fall back to browser navigation below.
    }
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.close();
    }
  }, [liffId]);

  if (error) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md items-center px-5 py-12">
        <section className="w-full border border-[var(--border)] bg-[var(--surface)] p-6" aria-labelledby="cart-error-title">
          <p className="text-xs font-bold tracking-[0.16em] text-[var(--accent)] uppercase">IRIS Cart</p>
          <h1 id="cart-error-title" className="mt-4 text-2xl font-semibold tracking-[-0.02em]">เปิดตะกร้าไม่สำเร็จ</h1>
          <p role="alert" className="mt-3 text-sm leading-6 text-[var(--muted)]">{error}</p>
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="mt-6 min-h-11 w-full bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            ลองใหม่
          </button>
        </section>
      </main>
    );
  }

  if (!cart) {
    return <CartLoading />;
  }

  return (
    <CartView
      cart={cart}
      notice={notice}
      pendingSku={pendingSku}
      onSetQuantity={(sku, quantity) => void mutate(sku, "PATCH", quantity)}
      onRemove={(sku) => void mutate(sku, "DELETE")}
      onClose={() => void closeCart()}
    />
  );
}

function CartLoading() {
  return (
    <main className="mx-auto min-h-screen max-w-md bg-[var(--surface)]" aria-busy="true" aria-label="กำลังโหลดตะกร้า">
      <div className="border-b border-[var(--border)] px-5 py-5">
        <div className="h-3 w-16 animate-pulse bg-[var(--border)]" />
        <div className="mt-4 h-8 w-36 animate-pulse bg-[var(--border)]" />
      </div>
      <div className="space-y-4 px-5 py-6">
        {[0, 1].map((item) => (
          <div key={item} className="h-40 animate-pulse border border-[var(--border)] bg-[var(--background)]" />
        ))}
      </div>
    </main>
  );
}
