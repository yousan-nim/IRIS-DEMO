import type { Metadata } from "next";
import { LiffEntryClient } from "./liff-entry-client.tsx";

export const metadata: Metadata = {
  title: "IRIS ผ่าน LINE",
  description: "เปิดตะกร้าและชำระเงินผ่าน LINE",
};

export default function LiffEntryPage() {
  return (
    <LiffEntryClient
      liffId={process.env.NEXT_PUBLIC_LINE_LIFF_ID?.trim() ?? ""}
    />
  );
}
