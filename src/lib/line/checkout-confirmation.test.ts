import assert from "node:assert/strict";
import test from "node:test";
import { isExplicitCheckoutConfirmation } from "./checkout-confirmation.ts";

test("checkout confirmation accepts only explicit current-message commands", () => {
  for (const phrase of [
    "จ่ายตัง",
    "จ่ายเงินเลย",
    "ชำระเงินเลย",
    "ยืนยันสั่งซื้อ",
    "ยืนยันการสั่งซื้อ",
    "สั่งซื้อเลย",
    "ยืนยันออเดอร์",
  ]) {
    assert.equal(isExplicitCheckoutConfirmation(phrase), true, phrase);
  }

  for (const phrase of [
    "อยากจ่ายตังต้องทำยังไง",
    "ขอดูยอดก่อนจ่าย",
    "ยังไม่ยืนยัน",
    "เช็คราคา",
    "",
  ]) {
    assert.equal(isExplicitCheckoutConfirmation(phrase), false, phrase);
  }
});
