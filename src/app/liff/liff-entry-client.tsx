"use client";

import { useEffect, useState } from "react";
import { authenticateLiff } from "@/lib/liff/browser-auth.ts";
import { liffDestination } from "@/lib/liff/navigation.ts";

export function LiffEntryClient({ liffId }: { liffId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;

    async function start() {
      setError(null);
      const destination = liffDestination(
        new URLSearchParams(window.location.search).get("liff.state"),
      );
      try {
        const liff = await authenticateLiff(liffId);
        if (liff && active) {
          window.location.replace(destination);
        }
      } catch (reason) {
        if (active) {
          setError(
            reason instanceof Error
              ? reason.message
              : "ไม่สามารถเปิด IRIS ผ่าน LINE ได้",
          );
        }
      }
    }

    void start();
    return () => {
      active = false;
    };
  }, [attempt, liffId]);

  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center px-5 py-12">
      <section
        className="w-full border border-[var(--border)] bg-[var(--surface)] p-6"
        aria-labelledby="liff-entry-title"
        aria-busy={!error}
      >
        <p className="text-xs font-bold tracking-[0.16em] text-[var(--accent)] uppercase">
          IRIS
        </p>
        <h1 id="liff-entry-title" className="mt-4 text-2xl font-semibold">
          {error ? "เปิดระบบไม่สำเร็จ" : "กำลังเปิดระบบ"}
        </h1>
        <p
          role={error ? "alert" : "status"}
          className="mt-3 text-sm leading-6 text-[var(--muted)]"
        >
          {error ?? "กำลังยืนยันตัวตนกับ LINE กรุณารอสักครู่"}
        </p>
        {error ? (
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="mt-6 min-h-11 w-full bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            ลองใหม่
          </button>
        ) : (
          <div className="mt-6 h-1 w-full overflow-hidden bg-[var(--border)]">
            <div className="h-full w-2/3 animate-pulse bg-[var(--accent)]" />
          </div>
        )}
      </section>
    </main>
  );
}
