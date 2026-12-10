import type { Metadata } from "next";
import { ProductsClient } from "./products-client.tsx";

export const metadata: Metadata = {
  title: "สินค้า | IRIS",
  description: "เลือกดูสินค้า IRIS แยกตามหมวดหมู่ผ่าน LINE",
};

export default function LiffProductsPage() {
  return (
    <ProductsClient
      liffId={process.env.NEXT_PUBLIC_LINE_LIFF_ID?.trim() ?? ""}
    />
  );
}
