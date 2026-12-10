import type { LiffCart } from "@/lib/liff/cart.ts";

const baht = new Intl.NumberFormat("th-TH", {
  style: "currency",
  currency: "THB",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

type CartViewProps = {
  cart: LiffCart;
  notice: string | null;
  pendingSku: string | null;
  onSetQuantity: (sku: string, quantity: number) => void;
  onRemove: (sku: string) => void;
  onClose: () => void;
};

export function CartView({
  cart,
  notice,
  pendingSku,
  onSetQuantity,
  onRemove,
  onClose,
}: CartViewProps) {
  const isBusy = pendingSku !== null;
  const canCheckout = cart.items.length > 0 && cart.items.every(
    (item) => item.isAvailable && item.quantityCartons <= item.stockCartons,
  );

  return (
    <main className="mx-auto min-h-screen max-w-md bg-[var(--surface)] pb-64 sm:border-x sm:border-[var(--border)]">
      <header className="sticky top-0 z-10 border-b border-[var(--border)] bg-[color:var(--surface)]/95 px-5 py-4 backdrop-blur">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[0.68rem] font-bold tracking-[0.18em] text-[var(--accent)] uppercase">IRIS Cart</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-[-0.025em]">ตะกร้าสินค้า</h1>
          </div>
          <span className="bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)]">
            {cart.totalQuantityCartons} ลัง
          </span>
        </div>
      </header>

      {notice ? (
        <p role="status" className="mx-5 mt-4 border-l-4 border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3 text-sm text-[var(--accent)]">
          {notice}
        </p>
      ) : null}

      {cart.items.length === 0 ? (
        <section className="px-5 py-20 text-center" aria-labelledby="empty-cart-title">
          <div className="mx-auto flex h-14 w-14 items-center justify-center border border-[var(--border)] bg-[var(--background)] text-xl" aria-hidden="true">0</div>
          <h2 id="empty-cart-title" className="mt-5 text-xl font-semibold">ยังไม่มีสินค้าในตะกร้า</h2>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">กลับไปที่แชตแล้วกด “ใส่ตะกร้า” บนสินค้าที่ต้องการ</p>
          <button type="button" onClick={onClose} className="mt-6 min-h-11 border border-[var(--accent)] px-5 py-3 text-sm font-semibold text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
            กลับไปเลือกสินค้า
          </button>
        </section>
      ) : (
        <ul className="space-y-4 px-5 py-6" aria-label="สินค้าในตะกร้า">
          {cart.items.map((item) => {
            const pending = pendingSku === item.sku;
            return (
              <li key={item.sku} className="border border-[var(--border)] p-4">
                <div className="flex gap-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center bg-[var(--background)] text-xs font-bold tracking-[0.12em] text-[var(--accent)]" aria-hidden="true">IRIS</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium text-[var(--muted)]">{item.sku}</p>
                        <h2 className="mt-1 font-semibold leading-5">{item.name}</h2>
                      </div>
                      {!item.isAvailable ? <span className="shrink-0 bg-[var(--warning-soft)] px-2 py-1 text-[0.68rem] font-semibold text-[var(--warning)]">ตรวจสอบสต็อก</span> : null}
                    </div>
                    <p className="mt-1 text-xs text-[var(--muted)]">{item.packageSize ?? "จำหน่ายเป็นลัง"}</p>
                    <p className="mt-3 text-sm font-semibold">{baht.format(item.unitPriceThb)} / ลัง</p>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-4 border-t border-[var(--border)] pt-4">
                  <div className="flex items-center border border-[var(--border)]" aria-label={`จำนวน ${item.name}`}>
                    <button type="button" aria-label={`ลดจำนวน ${item.name}`} disabled={isBusy || !item.isAvailable || item.quantityCartons <= 1} onClick={() => onSetQuantity(item.sku, item.quantityCartons - 1)} className="h-10 w-10 text-lg disabled:cursor-not-allowed disabled:text-[var(--border)]">−</button>
                    <output className="min-w-10 border-x border-[var(--border)] px-2 py-2 text-center text-sm font-semibold" aria-live="polite">{pending ? "…" : item.quantityCartons}</output>
                    <button type="button" aria-label={`เพิ่มจำนวน ${item.name}`} disabled={isBusy || !item.isAvailable || item.quantityCartons >= item.stockCartons || item.quantityCartons >= 999} onClick={() => onSetQuantity(item.sku, item.quantityCartons + 1)} className="h-10 w-10 text-lg disabled:cursor-not-allowed disabled:text-[var(--border)]">+</button>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-[var(--muted)]">รวม</p>
                    <p className="font-semibold">{baht.format(item.lineTotalThb)}</p>
                  </div>
                </div>
                <button type="button" disabled={isBusy} onClick={() => onRemove(item.sku)} className="mt-3 min-h-10 text-sm font-medium text-[var(--danger)] underline decoration-transparent underline-offset-4 hover:decoration-current disabled:cursor-not-allowed disabled:opacity-50">
                  ลบสินค้า
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <footer className="fixed inset-x-0 bottom-0 z-10 mx-auto max-w-md border-t border-[var(--border)] bg-[var(--surface)] px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:border-x">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs text-[var(--muted)]">ยอดรวม {cart.totalQuantityCartons} ลัง</p>
            <p className="mt-1 text-2xl font-semibold tracking-[-0.02em]">{baht.format(cart.totalThb)}</p>
          </div>
          <span className="text-xs text-[var(--muted)]">ยังไม่รวมค่าจัดส่ง</span>
        </div>
        {canCheckout ? (
          <a href="/liff/checkout" className="mt-4 block min-h-11 w-full bg-[var(--accent)] px-4 py-3 text-center text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
            ดำเนินการชำระเงิน
          </a>
        ) : cart.items.length > 0 ? (
          <button type="button" disabled className="mt-4 min-h-11 w-full bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white opacity-50">
            กรุณาตรวจสอบสต็อกก่อน
          </button>
        ) : null}
        <button type="button" onClick={onClose} className="mt-2 min-h-11 w-full border border-[var(--accent)] px-4 py-3 text-sm font-semibold text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
          เลือกสินค้าเพิ่ม
        </button>
      </footer>
    </main>
  );
}
