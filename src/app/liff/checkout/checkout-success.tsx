import type { LiffPlacedOrder } from "@/lib/liff/checkout.ts";

const baht = new Intl.NumberFormat("th-TH", {
  style: "currency",
  currency: "THB",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function CheckoutSuccess({
  order,
  onClose,
}: {
  order: LiffPlacedOrder;
  onClose: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center px-5 py-12">
      <section className="w-full border border-[var(--border)] bg-[var(--surface)] p-6 text-center" aria-labelledby="checkout-success-title">
        <div className="mx-auto flex h-14 w-14 items-center justify-center bg-[var(--accent-soft)] text-2xl font-bold text-[var(--accent)]" aria-hidden="true">✓</div>
        <p className="mt-5 text-xs font-bold tracking-[0.16em] text-[var(--accent)] uppercase">Order confirmed</p>
        <h1 id="checkout-success-title" className="mt-2 text-2xl font-semibold">สั่งซื้อสำเร็จ</h1>
        <p className="mt-3 text-sm leading-6 text-[var(--muted)]">เราได้รับคำสั่งซื้อแล้ว กรุณาชำระเงินปลายทางเมื่อได้รับสินค้า</p>

        <dl className="mt-6 divide-y divide-[var(--border)] border-y border-[var(--border)] text-left text-sm">
          <div className="flex justify-between gap-4 py-3"><dt className="text-[var(--muted)]">เลขคำสั่งซื้อ</dt><dd className="font-semibold">{order.orderNumber}</dd></div>
          <div className="flex justify-between gap-4 py-3"><dt className="text-[var(--muted)]">ยอดรวม</dt><dd className="font-semibold">{baht.format(order.totalThb)}</dd></div>
          <div className="flex justify-between gap-4 py-3"><dt className="text-[var(--muted)]">การชำระเงิน</dt><dd className="font-semibold">เก็บเงินปลายทาง</dd></div>
        </dl>

        <button type="button" onClick={onClose} className="mt-6 min-h-11 w-full bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
          กลับไปที่แชต
        </button>
      </section>
    </main>
  );
}
