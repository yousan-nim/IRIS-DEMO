import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { loadQuotationFonts, renderQuotationPdf } from "./pdf.ts";
import { quotationFixture } from "./quotation.fixture.ts";

test("quotation PDF renders Thai order snapshots as a valid single-page PDF", async () => {
  const fonts = await loadQuotationFonts();
  const bytes = await renderQuotationPdf(quotationFixture, fonts);

  assert.equal(Buffer.from(bytes.subarray(0, 5)).toString("ascii"), "%PDF-");
  assert.ok(bytes.byteLength > 10_000);

  const document = await PDFDocument.load(bytes);
  assert.equal(document.getPageCount(), 1);
  assert.equal(document.getTitle(), "Quotation QT-20261211-00000001");
});
