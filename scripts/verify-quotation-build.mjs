import { readFile } from "node:fs/promises";
import { join } from "node:path";

const tracePath = join(
  process.cwd(),
  ".next/server/app/api/v1/quotations/[orderId]/route.js.nft.json",
);
const requiredFonts = [
  "node_modules/@expo-google-fonts/noto-sans-thai/400Regular/NotoSansThai_400Regular.ttf",
  "node_modules/@expo-google-fonts/noto-sans-thai/600SemiBold/NotoSansThai_600SemiBold.ttf",
];

let trace;
try {
  trace = JSON.parse(await readFile(tracePath, "utf8"));
} catch {
  throw new Error("Quotation route trace is missing or invalid.");
}

if (!Array.isArray(trace.files)) {
  throw new Error("Quotation route trace does not contain a file list.");
}

const normalizedFiles = trace.files.map((file) => String(file).replaceAll("\\", "/"));
const missingFonts = requiredFonts.filter(
  (font) => !normalizedFiles.some((file) => file.endsWith(font)),
);

if (missingFonts.length > 0) {
  throw new Error(
    `Quotation route is missing ${missingFonts.length} required font asset(s).`,
  );
}

console.log("Quotation route includes both Thai font assets.");
