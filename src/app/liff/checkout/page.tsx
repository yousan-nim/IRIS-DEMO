import type { Metadata } from "next";
import { CheckoutClient } from "./checkout-client.tsx";

export const metadata: Metadata = {
  title: "ชำระเงิน | IRIS",
  description: "ยืนยันที่อยู่และสร้างคำสั่งซื้อ IRIS ผ่าน LINE",
};

export default function LiffCheckoutPage() {
  return (
    <CheckoutClient
      liffId={process.env.NEXT_PUBLIC_LINE_LIFF_ID?.trim() ?? ""}
    />
  );
}
