"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { filterCatalogProducts } from "@/lib/liff/product-filter.ts";
import type { ProductCatalog } from "@/lib/liff/product-catalog.ts";
import { CategorySidebar } from "./category-sidebar.tsx";
import { ProductGrid } from "./product-grid.tsx";

export function ProductCatalogView({ catalog }: { catalog: ProductCatalog }) {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [desktopSidebarVisible, setDesktopSidebarVisible] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const mobileClose = useRef<HTMLButtonElement>(null);
  const visibleProducts = filterCatalogProducts(
    catalog.products,
    selectedCategory,
  );

  const closeMobileSidebar = useCallback(() => {
    setMobileSidebarOpen(false);
    window.requestAnimationFrame(() => mobileTrigger.current?.focus());
  }, []);

  useEffect(() => {
    if (!mobileSidebarOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    mobileClose.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMobileSidebar();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [closeMobileSidebar, mobileSidebarOpen]);

  function selectCategory(category: string | null) {
    setSelectedCategory(category);
    if (mobileSidebarOpen) {
      closeMobileSidebar();
    }
  }

  function trapDrawerFocus(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key !== "Tab") {
      return;
    }
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>(
      "button:not([disabled])",
    );
    const first = buttons.item(0);
    const last = buttons.item(buttons.length - 1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  return (
    <main className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[color:var(--surface)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-[0.68rem] font-bold tracking-[0.18em] text-[var(--accent)] uppercase">
              IRIS Market
            </p>
            <h1 className="mt-1 truncate text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
              สินค้าของเรา
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              ref={mobileTrigger}
              type="button"
              aria-expanded={mobileSidebarOpen}
              aria-controls="mobile-category-sidebar"
              onClick={() => setMobileSidebarOpen(true)}
              className="inline-flex min-h-11 items-center gap-2 border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] md:hidden"
            >
              <MenuIcon />
              หมวดหมู่
            </button>
            <button
              type="button"
              aria-expanded={desktopSidebarVisible}
              aria-controls="desktop-category-sidebar"
              onClick={() => setDesktopSidebarVisible((visible) => !visible)}
              className="hidden min-h-11 items-center gap-2 border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] md:inline-flex"
            >
              <MenuIcon />
              {desktopSidebarVisible ? "ซ่อนหมวดหมู่" : "แสดงหมวดหมู่"}
            </button>
            <a
              href="/liff/cart"
              className="inline-flex min-h-11 items-center bg-[var(--accent)] px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              ตะกร้า
            </a>
          </div>
        </div>
      </header>

      <div
        className={`mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 sm:py-8 ${
          desktopSidebarVisible ? "md:grid-cols-[15rem_1fr]" : "md:grid-cols-1"
        }`}
      >
        {desktopSidebarVisible ? (
          <aside
            id="desktop-category-sidebar"
            className="hidden self-start border border-[var(--border)] bg-[var(--surface)] p-4 md:sticky md:top-28 md:block"
          >
            <CategorySidebar
              categories={catalog.categories}
              productCount={catalog.products.length}
              selectedCategory={selectedCategory}
              onSelect={selectCategory}
            />
          </aside>
        ) : null}

        <section aria-labelledby="catalog-heading" className="min-w-0">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[var(--accent)]">
                {selectedCategory ?? "ทุกหมวดหมู่"}
              </p>
              <h2 id="catalog-heading" className="mt-1 text-xl font-semibold">
                {selectedCategory ?? "สินค้าทั้งหมด"}
              </h2>
            </div>
            <p className="shrink-0 text-sm text-[var(--muted)]">
              {visibleProducts.length} รายการ
            </p>
          </div>
          <ProductGrid
            products={visibleProducts}
            selectedCategory={selectedCategory}
          />
        </section>
      </div>

      {mobileSidebarOpen ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            tabIndex={-1}
            aria-label="ปิดเมนูหมวดหมู่"
            onClick={closeMobileSidebar}
            className="absolute inset-0 h-full w-full bg-[#172033]/45"
          />
          <aside
            id="mobile-category-sidebar"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-category-title"
            onKeyDown={trapDrawerFocus}
            className="relative h-full w-[min(20rem,88vw)] overflow-y-auto bg-[var(--surface)] px-4 pb-8 pt-[max(1rem,env(safe-area-inset-top))] shadow-2xl"
          >
            <div className="mb-6 flex items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
              <h2 id="mobile-category-title" className="text-lg font-semibold">
                เลือกหมวดหมู่
              </h2>
              <button
                ref={mobileClose}
                type="button"
                aria-label="ปิดเมนูหมวดหมู่"
                onClick={closeMobileSidebar}
                className="h-11 w-11 border border-[var(--border)] text-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                ×
              </button>
            </div>
            <CategorySidebar
              categories={catalog.categories}
              productCount={catalog.products.length}
              selectedCategory={selectedCategory}
              onSelect={selectCategory}
            />
          </aside>
        </div>
      ) : null}
    </main>
  );
}

function MenuIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path d="M3 5h14M3 10h14M3 15h14" />
    </svg>
  );
}
