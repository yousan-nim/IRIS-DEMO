import type { Metadata } from "next";
import { CartClient } from "./cart-client.tsx";

export const metadata: Metadata = {
  title: "ตะกร้าสินค้า | IRIS",
  description: "ดูและแก้ไขตะกร้าสินค้า IRIS ผ่าน LINE",
};

export default function LiffCartPage() {
  return (
    <CartClient liffId={process.env.NEXT_PUBLIC_LINE_LIFF_ID?.trim() ?? ""} />
  );
}
