export default function Home() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <p className="text-sm font-bold tracking-[0.18em]">IRIS</p>
          <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
            Foundation ready
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
        <section className="grid gap-10 lg:grid-cols-[1.45fr_0.8fr] lg:items-start">
          <div>
            <p className="mb-4 text-xs font-bold tracking-[0.16em] text-[var(--accent)] uppercase">
              Quotation workspace
            </p>
            <h1 className="max-w-3xl text-4xl leading-tight font-semibold tracking-[-0.03em] sm:text-6xl">
              ระบบสินค้าและใบเสนอราคา พร้อมเริ่มพัฒนาต่อ
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-[var(--muted)] sm:text-lg">
              โครง Next.js, Supabase และ OpenAI SDK ถูกติดตั้งแล้ว
              ขั้นถัดไปคือเชื่อม session พนักงานกับ RLS ก่อนเปิดการค้นสินค้า
              และสร้างใบเสนอราคา
            </p>
          </div>

          <aside
            className="border border-[var(--border)] bg-[var(--surface)] p-6"
            aria-labelledby="project-status"
          >
            <h2 id="project-status" className="text-sm font-semibold">
              สถานะโปรเจกต์
            </h2>
            <dl className="mt-5 space-y-4 text-sm">
              <div className="flex items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
                <dt className="text-[var(--muted)]">Next.js App Router</dt>
                <dd className="font-semibold text-[var(--accent)]">พร้อม</dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
                <dt className="text-[var(--muted)]">Supabase SDK</dt>
                <dd className="font-semibold text-[var(--accent)]">ติดตั้งแล้ว</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[var(--muted)]">OpenAI SDK</dt>
                <dd className="font-semibold text-[var(--accent)]">ติดตั้งแล้ว</dd>
              </div>
            </dl>
          </aside>
        </section>

        <section className="mt-16 border-t border-[var(--border)] pt-8" aria-labelledby="next-steps">
          <h2 id="next-steps" className="text-lg font-semibold">
            ลำดับการพัฒนาถัดไป
          </h2>
          <ol className="mt-6 grid gap-px overflow-hidden border border-[var(--border)] bg-[var(--border)] md:grid-cols-3">
            <li className="bg-[var(--surface)] p-6">
              <span className="text-xs font-bold text-[var(--accent)]">01</span>
              <h3 className="mt-5 font-semibold">ยืนยันตัวตนพนักงาน</h3>
              <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
                เชื่อม Supabase session และตรวจชื่อใน staff_members ให้ผ่าน RLS
              </p>
            </li>
            <li className="bg-[var(--surface)] p-6">
              <span className="text-xs font-bold text-[var(--accent)]">02</span>
              <h3 className="mt-5 font-semibold">ค้นหาสินค้าด้วย AI</h3>
              <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
                เพิ่ม Responses API และ function calling สำหรับ search_products
              </p>
            </li>
            <li className="bg-[var(--surface)] p-6">
              <span className="text-xs font-bold text-[var(--accent)]">03</span>
              <h3 className="mt-5 font-semibold">จัดการใบเสนอราคา</h3>
              <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
                ตรวจสิทธิ์ก่อนใช้ secret key เพื่อสร้างหรือแก้ไขข้อมูลฝั่ง server
              </p>
            </li>
          </ol>
        </section>
      </main>

      <footer className="mx-auto max-w-6xl px-5 pb-8 text-xs text-[var(--muted)] sm:px-8">
        Secret keys remain server-side only.
      </footer>
    </div>
  );
}
