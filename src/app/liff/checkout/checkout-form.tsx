import type { FormEvent } from "react";
import type { LiffCart } from "@/lib/liff/cart.ts";
import type { LiffCheckoutInput } from "@/lib/liff/checkout.ts";
import type { LiffShippingAddress } from "@/lib/liff/shipping-address.ts";

export type CheckoutFormValues = Omit<LiffCheckoutInput, "requestId">;

const baht = new Intl.NumberFormat("th-TH", {
  style: "currency",
  currency: "THB",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

type CheckoutFormProps = {
  cart: LiffCart;
  initialAddress: LiffShippingAddress | null;
  isSubmitting: boolean;
  notice: string | null;
  onSubmit: (values: CheckoutFormValues) => void;
};

export function CheckoutForm({
  cart,
  initialAddress,
  isSubmitting,
  notice,
  onSubmit,
}: CheckoutFormProps) {
  const canCheckout = cart.items.every(
    (item) => item.isAvailable && item.quantityCartons <= item.stockCartons,
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSubmit({
      recipientName: field(form, "recipientName"),
      phone: field(form, "phone"),
      addressLine1: field(form, "addressLine1"),
      addressLine2: field(form, "addressLine2") || null,
      subdistrict: field(form, "subdistrict"),
      district: field(form, "district"),
      province: field(form, "province"),
      postalCode: field(form, "postalCode"),
      notes: field(form, "notes") || null,
    });
  }

  return (
    <form onSubmit={submit} className="pb-44">
      <section className="border-b border-[var(--border)] px-5 py-6" aria-labelledby="order-summary-title">
        <div className="flex items-center justify-between gap-4">
          <h2 id="order-summary-title" className="text-lg font-semibold">รายการสินค้า</h2>
          <a href="/liff/cart" className="text-sm font-semibold text-[var(--accent)] underline-offset-4 hover:underline">
            แก้ไขตะกร้า
          </a>
        </div>
        <ul className="mt-4 divide-y divide-[var(--border)]" aria-label="รายการสินค้าที่จะสั่งซื้อ">
          {cart.items.map((item) => (
            <li key={item.sku} className="flex justify-between gap-4 py-3 text-sm">
              <div>
                <p className="font-medium">{item.name}</p>
                <p className="mt-1 text-xs text-[var(--muted)]">{item.quantityCartons} ลัง · {item.sku}</p>
              </div>
              <p className="shrink-0 font-semibold">{baht.format(item.lineTotalThb)}</p>
            </li>
          ))}
        </ul>
      </section>

      <fieldset disabled={isSubmitting} className="border-0 px-5 py-6 disabled:opacity-70">
        <legend className="px-0 text-lg font-semibold">ที่อยู่จัดส่ง</legend>
        {initialAddress ? (
          <p className="mt-2 text-xs text-[var(--muted)]">
            เติมข้อมูลจากที่อยู่ล่าสุดในแชต LINE แล้ว กรุณาตรวจสอบก่อนยืนยัน
          </p>
        ) : null}
        <div className="mt-4 space-y-4">
          <TextField id="recipientName" label="ชื่อผู้รับ" autoComplete="name" maxLength={120} defaultValue={initialAddress?.recipientName ?? ""} required />
          <TextField id="phone" label="เบอร์โทรศัพท์" autoComplete="tel" inputMode="tel" maxLength={32} pattern="[0-9+() -]{8,32}" defaultValue={initialAddress?.phone ?? ""} required />
          <TextField id="addressLine1" label="ที่อยู่" autoComplete="address-line1" maxLength={250} placeholder="บ้านเลขที่ อาคาร ถนน" defaultValue={initialAddress?.addressLine1 ?? ""} required />
          <TextField id="addressLine2" label="รายละเอียดเพิ่มเติม (ถ้ามี)" autoComplete="address-line2" maxLength={250} placeholder="ชั้น ห้อง หมู่บ้าน" defaultValue={initialAddress?.addressLine2 ?? ""} />
          <div className="grid grid-cols-2 gap-3">
            <TextField id="subdistrict" label="แขวง/ตำบล" autoComplete="address-level4" maxLength={120} defaultValue={initialAddress?.subdistrict ?? ""} required />
            <TextField id="district" label="เขต/อำเภอ" autoComplete="address-level3" maxLength={120} defaultValue={initialAddress?.district ?? ""} required />
          </div>
          <div className="grid grid-cols-[1fr_7.5rem] gap-3">
            <TextField id="province" label="จังหวัด" autoComplete="address-level1" maxLength={120} defaultValue={initialAddress?.province ?? ""} required />
            <TextField id="postalCode" label="รหัสไปรษณีย์" autoComplete="postal-code" inputMode="numeric" maxLength={5} pattern="[0-9]{5}" defaultValue={initialAddress?.postalCode ?? ""} required />
          </div>
          <label htmlFor="notes" className="block text-sm font-medium">
            หมายเหตุ (ถ้ามี)
            <textarea id="notes" name="notes" rows={3} maxLength={500} className="mt-2 block w-full resize-y border border-[var(--border)] bg-white px-3 py-3 text-base outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)]" placeholder="เช่น โทรก่อนจัดส่ง" />
          </label>
        </div>
      </fieldset>

      <section className="border-y border-[var(--border)] px-5 py-5" aria-labelledby="payment-title">
        <h2 id="payment-title" className="text-lg font-semibold">วิธีชำระเงิน</h2>
        <div className="mt-3 flex items-center gap-3 border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3">
          <span className="flex h-5 w-5 items-center justify-center rounded-full border border-[var(--accent)]" aria-hidden="true"><span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" /></span>
          <div>
            <p className="text-sm font-semibold">เก็บเงินปลายทาง</p>
            <p className="mt-0.5 text-xs text-[var(--muted)]">ชำระเมื่อได้รับสินค้า</p>
          </div>
        </div>
      </section>

      {!canCheckout ? (
        <p role="alert" className="mx-5 mt-5 border-l-4 border-[var(--warning)] bg-[var(--warning-soft)] px-4 py-3 text-sm text-[var(--warning)]">
          มีสินค้าที่ต้องตรวจสอบสต็อก กรุณากลับไปแก้ไขตะกร้า
        </p>
      ) : null}
      {notice ? <p role="alert" className="mx-5 mt-5 border-l-4 border-[var(--danger)] bg-red-50 px-4 py-3 text-sm text-[var(--danger)]">{notice}</p> : null}

      <footer className="fixed inset-x-0 bottom-0 z-10 mx-auto max-w-md border-t border-[var(--border)] bg-[var(--surface)] px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:border-x">
        <div className="flex items-end justify-between gap-4">
          <div><p className="text-xs text-[var(--muted)]">ยอดชำระทั้งหมด</p><p className="mt-1 text-2xl font-semibold">{baht.format(cart.totalThb)}</p></div>
          <span className="text-xs text-[var(--muted)]">ส่งฟรี · COD</span>
        </div>
        <button type="submit" disabled={isSubmitting || !canCheckout} className="mt-4 min-h-11 w-full bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
          {isSubmitting ? "กำลังยืนยันคำสั่งซื้อ…" : "ยืนยันคำสั่งซื้อ"}
        </button>
      </footer>
    </form>
  );
}

type TextFieldProps = {
  id: string;
  label: string;
  autoComplete: string;
  maxLength: number;
  required?: boolean;
  placeholder?: string;
  inputMode?: "text" | "tel" | "numeric";
  pattern?: string;
  defaultValue?: string;
};

function TextField({ id, label, ...input }: TextFieldProps) {
  return (
    <label htmlFor={id} className="block text-sm font-medium">
      {label}
      <input id={id} name={id} type="text" {...input} className="mt-2 block min-h-11 w-full border border-[var(--border)] bg-white px-3 py-2 text-base outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)]" />
    </label>
  );
}
