export function isExplicitCheckoutConfirmation(question: string): boolean {
  const normalized = question.trim().replace(/\s+/gu, " ");
  return /^(?:จ่าย(?:ตัง(?:ค์)?|เงิน)(?:เลย)?|ชำระเงิน(?:เลย)?|ยืนยัน(?:การ)?สั่งซื้อ|สั่งซื้อเลย|ยืนยันออเดอร์)$/u.test(
    normalized,
  );
}
