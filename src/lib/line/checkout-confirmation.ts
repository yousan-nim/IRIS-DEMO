import type { LinePendingAction } from "./conversation-context.ts";

export function isExplicitCheckoutConfirmation(
  question: string,
  pendingAction: LinePendingAction | null = null,
): boolean {
  const normalized = question.trim().replace(/\s+/gu, " ");
  if (
    /^(?:จ่าย(?:ตัง(?:ค์)?|เงิน)(?:ได้เลย|เลย)?|ชำระเงิน(?:ได้เลย|เลย)?|ยืนยันชำระเงิน|ยืนยัน(?:การ|คำ)?สั่งซื้อ|สั่งซื้อเลย|ยืนยันออเดอร์)$/u.test(
      normalized,
    )
  ) {
    return true;
  }

  return (
    pendingAction === "AWAITING_CHECKOUT_CONFIRMATION" &&
    /^(?:ยืนยัน(?:อีกครั้ง)?|ยืนยังสั่งซื้อ|เก็บเงินปลายทาง|สรุปเลย)$/u.test(
      normalized,
    )
  );
}
