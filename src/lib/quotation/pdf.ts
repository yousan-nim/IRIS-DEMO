import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import {
  PDFDocument,
  rgb,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import type { LineOrderQuotation } from "./quotation.ts";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 42;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const TEAL = rgb(0.02, 0.48, 0.43);
const DARK = rgb(0.08, 0.12, 0.18);
const MUTED = rgb(0.38, 0.42, 0.48);
const LIGHT = rgb(0.95, 0.97, 0.97);
const BORDER = rgb(0.82, 0.85, 0.87);

export type QuotationFonts = {
  regular: Uint8Array;
  semiBold: Uint8Array;
};

type EmbeddedFonts = {
  regular: PDFFont;
  semiBold: PDFFont;
};

const moduleRequire = createRequire(import.meta.url);

export async function loadQuotationFonts(): Promise<QuotationFonts> {
  const packageRoot = dirname(
    moduleRequire.resolve("@expo-google-fonts/noto-sans-thai/package.json"),
  );
  const [regular, semiBold] = await Promise.all([
    readFile(join(packageRoot, "400Regular", "NotoSansThai_400Regular.ttf")),
    readFile(join(packageRoot, "600SemiBold", "NotoSansThai_600SemiBold.ttf")),
  ]);
  return { regular, semiBold };
}

function quotationNumber(orderNumber: string): string {
  return orderNumber.replace(/^ORD-/, "QT-");
}

function money(value: number): string {
  const normalizedValue = Math.abs(value) < 0.005 ? 0 : value;
  return new Intl.NumberFormat("th-TH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(normalizedValue);
}

function localDate(value: string): string {
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "medium",
    timeZone: "Asia/Bangkok",
  }).format(new Date(value));
}

function splitLongSegment(
  value: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): string[] {
  const graphemes = [
    ...new Intl.Segmenter("th", { granularity: "grapheme" }).segment(value),
  ].map((part) => part.segment);
  const lines: string[] = [];
  let line = "";
  for (const grapheme of graphemes) {
    const next = `${line}${grapheme}`;
    if (line && font.widthOfTextAtSize(next, size) > maxWidth) {
      lines.push(line);
      line = grapheme;
    } else {
      line = next;
    }
  }
  if (line) {
    lines.push(line);
  }
  return lines;
}

function wrapText(
  value: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): string[] {
  const segments = [
    ...new Intl.Segmenter("th", { granularity: "word" }).segment(value),
  ].map((part) => part.segment);
  const lines: string[] = [];
  let line = "";

  for (const segment of segments) {
    const next = `${line}${segment}`;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) {
      line = next;
      continue;
    }
    if (line.trim()) {
      lines.push(line.trimEnd());
      line = "";
    }
    const chunks = splitLongSegment(segment, font, size, maxWidth);
    if (chunks.length > 1) {
      lines.push(...chunks.slice(0, -1));
    }
    line = chunks.at(-1) ?? "";
  }
  if (line.trim()) {
    lines.push(line.trimEnd());
  }
  return lines.length > 0 ? lines : [""];
}

function drawRightText(
  page: PDFPage,
  text: string,
  right: number,
  y: number,
  font: PDFFont,
  size: number,
  color = DARK,
): void {
  page.drawText(text, {
    x: right - font.widthOfTextAtSize(text, size),
    y,
    font,
    size,
    color,
  });
}

function drawDocumentHeader(
  page: PDFPage,
  fonts: EmbeddedFonts,
  quotation: LineOrderQuotation,
  continued: boolean,
): number {
  page.drawText("IRIS DEMO", {
    x: MARGIN,
    y: PAGE_HEIGHT - MARGIN - 4,
    font: fonts.semiBold,
    size: 18,
    color: TEAL,
  });
  page.drawText("AI Commerce Assistant", {
    x: MARGIN,
    y: PAGE_HEIGHT - MARGIN - 22,
    font: fonts.regular,
    size: 8.5,
    color: MUTED,
  });

  drawRightText(
    page,
    continued ? "ใบเสนอราคา (ต่อ) / QUOTATION" : "ใบเสนอราคา / QUOTATION",
    PAGE_WIDTH - MARGIN,
    PAGE_HEIGHT - MARGIN - 4,
    fonts.semiBold,
    15,
  );
  drawRightText(
    page,
    quotationNumber(quotation.orderNumber),
    PAGE_WIDTH - MARGIN,
    PAGE_HEIGHT - MARGIN - 24,
    fonts.regular,
    9,
    MUTED,
  );
  page.drawLine({
    start: { x: MARGIN, y: PAGE_HEIGHT - MARGIN - 38 },
    end: { x: PAGE_WIDTH - MARGIN, y: PAGE_HEIGHT - MARGIN - 38 },
    thickness: 1.2,
    color: TEAL,
  });
  return PAGE_HEIGHT - MARGIN - 58;
}

function drawTableHeader(
  page: PDFPage,
  fonts: EmbeddedFonts,
  y: number,
): number {
  const height = 25;
  page.drawRectangle({
    x: MARGIN,
    y: y - height,
    width: CONTENT_WIDTH,
    height,
    color: TEAL,
  });
  const labels = ["#", "สินค้า / Product", "จำนวน", "ราคา/ลัง", "รวม"];
  const widths = [28, 245, 52, 88, 98];
  let x = MARGIN;
  labels.forEach((label, index) => {
    const width = widths[index] ?? 0;
    if (index < 2) {
      page.drawText(label, {
        x: x + 7,
        y: y - 16,
        font: fonts.semiBold,
        size: 8.5,
        color: rgb(1, 1, 1),
      });
    } else {
      drawRightText(
        page,
        label,
        x + width - 7,
        y - 16,
        fonts.semiBold,
        8.5,
        rgb(1, 1, 1),
      );
    }
    x += width;
  });
  return y - height;
}

function drawFooter(
  page: PDFPage,
  fonts: EmbeddedFonts,
  pageNumber: number,
  pageCount: number,
): void {
  page.drawLine({
    start: { x: MARGIN, y: 34 },
    end: { x: PAGE_WIDTH - MARGIN, y: 34 },
    thickness: 0.6,
    color: BORDER,
  });
  page.drawText("เอกสารนี้สร้างจากข้อมูลออเดอร์ในระบบ IRIS DEMO", {
    x: MARGIN,
    y: 20,
    font: fonts.regular,
    size: 7.5,
    color: MUTED,
  });
  drawRightText(
    page,
    `หน้า ${pageNumber}/${pageCount}`,
    PAGE_WIDTH - MARGIN,
    20,
    fonts.regular,
    7.5,
    MUTED,
  );
}

export async function renderQuotationPdf(
  quotation: LineOrderQuotation,
  fontBytes: QuotationFonts,
): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  const fonts: EmbeddedFonts = {
    regular: await document.embedFont(fontBytes.regular, { subset: true }),
    semiBold: await document.embedFont(fontBytes.semiBold, { subset: true }),
  };
  const quoteNumber = quotationNumber(quotation.orderNumber);
  document.setTitle(`Quotation ${quoteNumber}`);
  document.setAuthor("IRIS DEMO");
  document.setSubject(`Order quotation ${quotation.orderNumber}`);
  document.setCreator("IRIS DEMO");
  document.setProducer("IRIS DEMO");

  let page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = drawDocumentHeader(page, fonts, quotation, false);

  page.drawRectangle({
    x: MARGIN,
    y: y - 116,
    width: CONTENT_WIDTH,
    height: 108,
    color: LIGHT,
    borderColor: BORDER,
    borderWidth: 0.7,
  });
  page.drawText("ข้อมูลลูกค้า / Customer", {
    x: MARGIN + 12,
    y: y - 26,
    font: fonts.semiBold,
    size: 10,
    color: DARK,
  });
  page.drawText(quotation.address.recipientName, {
    x: MARGIN + 12,
    y: y - 45,
    font: fonts.regular,
    size: 9,
    color: DARK,
  });
  page.drawText(`โทร ${quotation.address.phone}`, {
    x: MARGIN + 12,
    y: y - 63,
    font: fonts.regular,
    size: 8.5,
    color: MUTED,
  });
  const addressText = [
    quotation.address.addressLine1,
    quotation.address.addressLine2,
    quotation.address.subdistrict,
    quotation.address.district,
    quotation.address.province,
    quotation.address.postalCode,
  ]
    .filter(Boolean)
    .join(" ");
  wrapText(addressText, fonts.regular, 8.5, 285)
    .slice(0, 2)
    .forEach((line, index) => {
      page.drawText(line, {
        x: MARGIN + 12,
        y: y - 81 - index * 14,
        font: fonts.regular,
        size: 8.5,
        color: MUTED,
      });
    });

  const metadataX = MARGIN + 330;
  const metadata = [
    ["วันที่", localDate(quotation.placedAt)],
    ["เลขออเดอร์", quotation.orderNumber],
    ["สถานะ", quotation.status === "confirmed" ? "ยืนยันแล้ว" : quotation.status],
    ["การชำระเงิน", "เก็บเงินปลายทาง"],
  ];
  metadata.forEach(([label, value], index) => {
    page.drawText(label ?? "", {
      x: metadataX,
      y: y - 27 - index * 20,
      font: fonts.regular,
      size: 8.2,
      color: MUTED,
    });
    drawRightText(
      page,
      value ?? "",
      PAGE_WIDTH - MARGIN - 12,
      y - 27 - index * 20,
      fonts.semiBold,
      8.5,
    );
  });

  y -= 132;
  y = drawTableHeader(page, fonts, y);
  const columnWidths = [28, 245, 52, 88, 98];

  for (const [index, item] of quotation.items.entries()) {
    const nameLines = wrapText(item.productName, fonts.regular, 8.5, 229);
    const rowHeight = Math.max(38, nameLines.length * 13 + 22);
    if (y - rowHeight < 180) {
      page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = drawDocumentHeader(page, fonts, quotation, true);
      y = drawTableHeader(page, fonts, y);
    }

    if (index % 2 === 1) {
      page.drawRectangle({
        x: MARGIN,
        y: y - rowHeight,
        width: CONTENT_WIDTH,
        height: rowHeight,
        color: LIGHT,
      });
    }
    page.drawLine({
      start: { x: MARGIN, y: y - rowHeight },
      end: { x: PAGE_WIDTH - MARGIN, y: y - rowHeight },
      thickness: 0.5,
      color: BORDER,
    });
    page.drawText(String(index + 1), {
      x: MARGIN + 8,
      y: y - 18,
      font: fonts.regular,
      size: 8.5,
      color: MUTED,
    });
    nameLines.forEach((line, lineIndex) => {
      page.drawText(line, {
        x: MARGIN + columnWidths[0] + 7,
        y: y - 16 - lineIndex * 13,
        font: fonts.regular,
        size: 8.5,
        color: DARK,
      });
    });
    page.drawText(item.sku, {
      x: MARGIN + columnWidths[0] + 7,
      y: y - rowHeight + 8,
      font: fonts.regular,
      size: 7.2,
      color: MUTED,
    });

    let right = MARGIN + columnWidths[0] + columnWidths[1];
    drawRightText(
      page,
      String(item.quantityCartons),
      right + columnWidths[2] - 7,
      y - 18,
      fonts.regular,
      8.5,
    );
    right += columnWidths[2];
    drawRightText(
      page,
      money(item.unitPriceThb),
      right + columnWidths[3] - 7,
      y - 18,
      fonts.regular,
      8.5,
    );
    right += columnWidths[3];
    drawRightText(
      page,
      money(item.lineTotalThb),
      right + columnWidths[4] - 7,
      y - 18,
      fonts.semiBold,
      8.5,
    );
    y -= rowHeight;
  }

  if (y < 196) {
    page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    y = drawDocumentHeader(page, fonts, quotation, true);
  }

  const totals = [
    ["ยอดสินค้า", quotation.subtotalThb],
    ["ส่วนลด", -quotation.discountThb],
    ["ค่าจัดส่ง", quotation.shippingFeeThb],
    ["ภาษี", quotation.taxThb],
  ] as const;
  const totalsX = MARGIN + 292;
  y -= 18;
  totals.forEach(([label, value], index) => {
    page.drawText(label, {
      x: totalsX,
      y: y - index * 19,
      font: fonts.regular,
      size: 8.5,
      color: MUTED,
    });
    drawRightText(
      page,
      money(value),
      PAGE_WIDTH - MARGIN,
      y - index * 19,
      fonts.regular,
      8.5,
    );
  });
  const grandY = y - totals.length * 19 - 5;
  page.drawRectangle({
    x: totalsX - 10,
    y: grandY - 10,
    width: PAGE_WIDTH - MARGIN - totalsX + 10,
    height: 31,
    color: TEAL,
  });
  page.drawText("ยอดรวมสุทธิ", {
    x: totalsX,
    y: grandY,
    font: fonts.semiBold,
    size: 10,
    color: rgb(1, 1, 1),
  });
  drawRightText(
    page,
    `${money(quotation.grandTotalThb)} THB`,
    PAGE_WIDTH - MARGIN - 8,
    grandY,
    fonts.semiBold,
    10,
    rgb(1, 1, 1),
  );
  page.drawText("เงื่อนไขการชำระเงิน: เก็บเงินปลายทางเมื่อได้รับสินค้า", {
    x: MARGIN,
    y: grandY - 38,
    font: fonts.regular,
    size: 8.5,
    color: MUTED,
  });

  const pages = document.getPages();
  pages.forEach((documentPage, index) => {
    drawFooter(documentPage, fonts, index + 1, pages.length);
  });

  return document.save();
}
