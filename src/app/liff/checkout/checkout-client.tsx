"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LiffCart } from "@/lib/liff/cart.ts";
import type { LiffPlacedOrder } from "@/lib/liff/checkout.ts";
import type { LiffShippingAddress } from "@/lib/liff/shipping-address.ts";
import {
  loadLiffCart,
  loadLiffShippingAddress,
  submitLiffCheckout,
} from "@/lib/liff/browser-api.ts";
import {
  authenticateLiff,
  initializeLiff,
} from "@/lib/liff/browser-auth.ts";
import {
  CheckoutForm,
  type CheckoutFormValues,
} from "./checkout-form.tsx";
import { CheckoutSuccess } from "./checkout-success.tsx";

function createRequestId(): string {
  if (typeof window.crypto?.randomUUID !== "function") {
    throw new Error("เบราว์เซอร์นี้ไม่รองรับการยืนยันคำสั่งซื้อ กรุณาอัปเดต LINE");
  }
  return window.crypto.randomUUID();
}

export function CheckoutClient({ liffId }: { liffId: string }) {
  const router = useRouter();
  const [cart, setCart] = useState<LiffCart | null>(null);
  const [shippingAddress, setShippingAddress] = useState<
    LiffShippingAddress | null | undefined
  >(undefined);
  const [order, setOrder] = useState<LiffPlacedOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const requestId = useRef<string | null>(null);

  useEffect(() => {
    let active = true;

    async function start() {
      setCart(null);
      setShippingAddress(undefined);
      setError(null);
      setNotice(null);
      try {
        const liff = await authenticateLiff(liffId);
        if (!liff) {
          return;
        }
        const [nextCart, nextAddress] = await Promise.all([
          loadLiffCart(),
          loadLiffShippingAddress(),
        ]);
        if (active) {
          setCart(nextCart);
          setShippingAddress(nextAddress);
        }
      } catch (reason) {
        if (active) {
          setError(
            reason instanceof Error
              ? reason.message
              : "ไม่สามารถเปิดหน้าชำระเงินได้",
          );
        }
      }
    }

    void start();
    return () => {
      active = false;
    };
  }, [attempt, liffId]);

  const placeOrder = useCallback(async (values: CheckoutFormValues) => {
    if (isSubmitting) {
      return;
    }
    setIsSubmitting(true);
    setNotice(null);
    try {
      requestId.current ??= createRequestId();
      const placedOrder = await submitLiffCheckout({
        requestId: requestId.current,
        ...values,
      });
      setOrder(placedOrder);
    } catch (reason) {
      setNotice(
        reason instanceof Error
          ? reason.message
          : "ไม่สามารถสร้างคำสั่งซื้อได้",
      );
    } finally {
      setIsSubmitting(false);
    }
  }, [isSubmitting]);

  const close = useCallback(async () => {
    try {
      const liff = await initializeLiff(liffId);
      if (liff.isInClient()) {
        liff.closeWindow();
        return;
      }
    } catch {
      // Use browser navigation when LIFF is not available.
    }
    router.push("/liff/cart");
  }, [liffId, router]);

  if (order) {
    return <CheckoutSuccess order={order} onClose={() => void close()} />;
  }

  if (error) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md items-center px-5 py-12">
        <section className="w-full border border-[var(--border)] bg-[var(--surface)] p-6" aria-labelledby="checkout-error-title">
          <p className="text-xs font-bold tracking-[0.16em] text-[var(--accent)] uppercase">IRIS Checkout</p>
          <h1 id="checkout-error-title" className="mt-4 text-2xl font-semibold">เปิดหน้าชำระเงินไม่สำเร็จ</h1>
          <p role="alert" className="mt-3 text-sm leading-6 text-[var(--muted)]">{error}</p>
          <button type="button" onClick={() => setAttempt((value) => value + 1)} className="mt-6 min-h-11 w-full bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">ลองใหม่</button>
          <a href="/liff/cart" className="mt-4 block min-h-11 border border-[var(--accent)] px-4 py-3 text-center text-sm font-semibold text-[var(--accent)]">กลับไปตะกร้า</a>
        </section>
      </main>
    );
  }

  if (!cart || shippingAddress === undefined) {
    return <CheckoutLoading />;
  }

  if (cart.items.length === 0) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md items-center px-5 py-12">
        <section className="w-full border border-[var(--border)] bg-[var(--surface)] p-6 text-center" aria-labelledby="checkout-empty-title">
          <p className="text-xs font-bold tracking-[0.16em] text-[var(--accent)] uppercase">IRIS Checkout</p>
          <h1 id="checkout-empty-title" className="mt-4 text-2xl font-semibold">ไม่มีสินค้าให้ชำระเงิน</h1>
          <p className="mt-3 text-sm leading-6 text-[var(--muted)]">เพิ่มสินค้าลงตะกร้าจากแชตก่อนดำเนินการต่อ</p>
          <a href="/liff/cart" className="mt-6 block min-h-11 bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white">กลับไปตะกร้า</a>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-md bg-[var(--surface)] sm:border-x sm:border-[var(--border)]">
      <header className="sticky top-0 z-10 border-b border-[var(--border)] bg-[color:var(--surface)]/95 px-5 py-4 backdrop-blur">
        <a href="/liff/cart" className="text-sm font-semibold text-[var(--accent)]">← กลับไปตะกร้า</a>
        <h1 className="mt-2 text-2xl font-semibold tracking-[-0.025em]">ชำระเงิน</h1>
        <p className="mt-1 text-xs text-[var(--muted)]">ตรวจสอบสินค้าและกรอกที่อยู่จัดส่ง</p>
      </header>
      <CheckoutForm
        cart={cart}
        initialAddress={shippingAddress}
        isSubmitting={isSubmitting}
        notice={notice}
        onSubmit={(values) => void placeOrder(values)}
      />
    </main>
  );
}

function CheckoutLoading() {
  return (
    <main className="mx-auto min-h-screen max-w-md bg-[var(--surface)]" aria-busy="true" aria-label="กำลังโหลดหน้าชำระเงิน">
      <div className="border-b border-[var(--border)] px-5 py-5"><div className="h-3 w-20 animate-pulse bg-[var(--border)]" /><div className="mt-4 h-8 w-32 animate-pulse bg-[var(--border)]" /></div>
      <div className="space-y-4 px-5 py-6"><div className="h-36 animate-pulse border border-[var(--border)] bg-[var(--background)]" /><div className="h-80 animate-pulse border border-[var(--border)] bg-[var(--background)]" /></div>
    </main>
  );
}
