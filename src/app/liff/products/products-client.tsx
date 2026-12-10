"use client";

import { useEffect, useState } from "react";
import { loadLiffProductCatalog } from "@/lib/liff/browser-api.ts";
import { authenticateLiff } from "@/lib/liff/browser-auth.ts";
import type { ProductCatalog } from "@/lib/liff/product-catalog.ts";
import { ProductCatalogView } from "./product-catalog-view.tsx";

export function ProductsClient({ liffId }: { liffId: string }) {
  const [catalog, setCatalog] = useState<ProductCatalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;

    async function start() {
      setCatalog(null);
      setError(null);

      try {
        const liff = await authenticateLiff(liffId);
        if (!liff) {
          return;
        }

        const nextCatalog = await loadLiffProductCatalog();
        if (active) {
          setCatalog(nextCatalog);
        }
      } catch (reason) {
        if (active) {
          setError(
            reason instanceof Error
              ? reason.message
              : "ไม่สามารถเปิดรายการสินค้าได้ กรุณาลองใหม่อีกครั้ง",
          );
        }
      }
    }

    void start();
    return () => {
      active = false;
    };
  }, [attempt, liffId]);

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5 py-12">
        <section
          className="w-full max-w-md border border-[var(--border)] bg-[var(--surface)] p-7 shadow-sm"
          aria-labelledby="products-error-title"
        >
          <p className="text-xs font-bold tracking-[0.18em] text-[var(--accent)] uppercase">
            IRIS Products
          </p>
          <h1
            id="products-error-title"
            className="mt-4 text-2xl font-semibold tracking-[-0.025em]"
          >
            เปิดรายการสินค้าไม่สำเร็จ
          </h1>
          <p role="alert" className="mt-3 text-sm leading-6 text-[var(--muted)]">
            {error}
          </p>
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

  if (!catalog) {
    return <ProductsLoading />;
  }

  return <ProductCatalogView catalog={catalog} />;
}

function ProductsLoading() {
  return (
    <main className="min-h-screen" aria-busy="true" aria-label="กำลังโหลดรายการสินค้า">
      <div className="border-b border-[var(--border)] bg-[var(--surface)] px-5 py-6">
        <div className="mx-auto max-w-7xl">
          <div className="h-3 w-20 animate-pulse bg-[var(--border)]" />
          <div className="mt-4 h-9 w-56 animate-pulse bg-[var(--border)]" />
        </div>
      </div>
      <div className="mx-auto grid max-w-7xl gap-6 px-5 py-8 md:grid-cols-[15rem_1fr]">
        <div className="hidden h-72 animate-pulse border border-[var(--border)] bg-[var(--surface)] md:block" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-72 animate-pulse border border-[var(--border)] bg-[var(--surface)]"
            />
          ))}
        </div>
      </div>
    </main>
  );
}
