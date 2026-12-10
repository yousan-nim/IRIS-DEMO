import type { ProductCatalogProduct } from "@/lib/liff/product-catalog.ts";

const baht = new Intl.NumberFormat("th-TH", {
  style: "currency",
  currency: "THB",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function ProductGrid({
  products,
  selectedCategory,
}: {
  products: ProductCatalogProduct[];
  selectedCategory: string | null;
}) {
  if (products.length === 0) {
    return (
      <section className="border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center">
        <p className="text-lg font-semibold">ยังไม่มีสินค้าในหมวดนี้</p>
        <p className="mt-2 text-sm text-[var(--muted)]">
          ลองเลือกหมวดหมู่อื่นเพื่อดูสินค้าที่พร้อมจำหน่าย
        </p>
      </section>
    );
  }

  return (
    <ul
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
      aria-label={
        selectedCategory
          ? `สินค้าในหมวด ${selectedCategory}`
          : "สินค้าทั้งหมด"
      }
    >
      {products.map((product) => (
        <li
          key={product.sku}
          className="group flex min-h-80 flex-col border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(23,32,51,0.04)] transition hover:-translate-y-0.5 hover:border-[#b8c2cb] hover:shadow-[0_10px_28px_rgba(23,32,51,0.08)]"
        >
          <div className="flex items-start justify-between gap-3">
            <span className="bg-[var(--accent-soft)] px-2.5 py-1 text-[0.68rem] font-bold tracking-[0.08em] text-[var(--accent)] uppercase">
              {product.category}
            </span>
            <span
              className={`text-xs font-semibold ${
                product.isInStock
                  ? "text-[var(--accent)]"
                  : "text-[var(--danger)]"
              }`}
            >
              {product.isInStock ? "พร้อมจำหน่าย" : "สินค้าหมด"}
            </span>
          </div>

          <div className="mt-8">
            <p className="text-xs font-semibold tracking-[0.12em] text-[var(--muted)] uppercase">
              {product.brand ?? "IRIS SELECT"}
            </p>
            <h2 className="mt-2 text-xl font-semibold leading-7 tracking-[-0.02em]">
              {product.name}
            </h2>
            <p className="mt-2 min-h-10 text-sm leading-5 text-[var(--muted)]">
              {product.description ?? "สินค้าคัดสรรสำหรับลูกค้า IRIS"}
            </p>
          </div>

          <dl className="mt-6 space-y-2 border-t border-[var(--border)] pt-4 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-[var(--muted)]">ขนาดบรรจุ</dt>
              <dd className="text-right font-medium">
                {product.packageSize ?? "จำหน่ายเป็นลัง"}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[var(--muted)]">คงเหลือ</dt>
              <dd className="text-right font-medium">
                {product.isInStock ? `${product.stockCartons} ลัง` : "หมดชั่วคราว"}
              </dd>
            </div>
          </dl>

          <div className="mt-auto flex items-end justify-between gap-4 pt-6">
            <div>
              <p className="text-xs text-[var(--muted)]">ราคาต่อลัง</p>
              <p className="mt-1 text-2xl font-semibold tracking-[-0.03em]">
                {baht.format(product.pricePerCarton)}
              </p>
            </div>
            <span className="text-[0.68rem] font-medium text-[var(--muted)]">
              {product.sku}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
