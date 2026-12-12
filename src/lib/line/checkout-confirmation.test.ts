import assert from "node:assert/strict";
import test from "node:test";
import { isExplicitCheckoutConfirmation } from "./checkout-confirmation.ts";

test("checkout confirmation accepts only explicit current-message commands", () => {
  for (const phrase of [
    "จ่ายตัง",
    "จ่ายเงินเลย",
    "ชำระเงินเลย",
    "ชำระเงินได้เลย",
    "ยืนยันชำระเงิน",
    "ยืนยันสั่งซื้อ",
    "ยืนยันการสั่งซื้อ",
    "ยืนยันคำสั่งซื้อ",
    "สั่งซื้อเลย",
    "ยืนยันออเดอร์",
  ]) {
    assert.equal(isExplicitCheckoutConfirmation(phrase), true, phrase);
  }

  for (const phrase of [
    "อยากจ่ายตังต้องทำยังไง",
    "ขอดูยอดก่อนจ่าย",
    "ยังไม่ยืนยัน",
    "ยังไม่ยืนยันคำสั่งซื้อ",
    "ขอแก้ตะกร้าก่อน",
    "ยกเลิก",
    "เช็คราคา",
    "",
  ]) {
    assert.equal(isExplicitCheckoutConfirmation(phrase), false, phrase);
  }
});

test("contextual confirmations require a pending checkout", () => {
  for (const phrase of [
    "ยืนยัน",
    "ยืนยังสั่งซื้อ",
    "ยืนยันอีกครั้ง",
    "เก็บเงินปลายทาง",
    "สรุปเลย",
  ]) {
    assert.equal(isExplicitCheckoutConfirmation(phrase), false, phrase);
    assert.equal(
      isExplicitCheckoutConfirmation(
        phrase,
        "AWAITING_CHECKOUT_CONFIRMATION",
      ),
      true,
      phrase,
    );
  }

  assert.equal(
    isExplicitCheckoutConfirmation("ยืนยัน", "AWAITING_ADDRESS"),
    false,
  );
});
