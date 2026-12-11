import type { LinePendingAction } from "./conversation-context.ts";

export function isExplicitCheckoutConfirmation(
  question: string,
  pendingAction: LinePendingAction | null = null,
): boolean {
  const normalized = question.trim().replace(/\s+/gu, " ");
  if (
    /^(?:จ่าย(?:ตัง(?:ค์)?|เงิน)(?:เลย)?|ชำระเงิน(?:เลย)?|ยืนยันชำระเงิน|ยืนยัน(?:การ)?สั่งซื้อ|สั่งซื้อเลย|ยืนยันออเดอร์)$/u.test(
      normalized,
    )
  ) {
    return true;
  }

  return (
    pendingAction === "AWAITING_CHECKOUT_CONFIRMATION" &&
    /^(?:ยืนยัน|ยืนยังสั่งซื้อ)$/u.test(normalized)
  );
}
