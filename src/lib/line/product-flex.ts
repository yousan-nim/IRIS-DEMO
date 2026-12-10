import type { messagingApi } from "@line/bot-sdk";
import type { Product } from "../../app/api/llm/tools/search-products.ts";
import { isProductImagePath } from "../products/image-path.ts";

const BUCKET_NAME = "product-images";
const MAX_PRODUCT_CARDS = 5;
const MAX_ALT_TEXT_LENGTH = 1_500;
const CART_SKU_PATTERN = /^IRIS-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;

type ProductFlexOptions = {
  supabaseUrl: string;
};

function publicImageUrl(supabaseUrl: string, imagePath: string): string {
  if (!isProductImagePath(imagePath)) {
    throw new Error("Invalid product image path.");
  }

  let projectUrl: URL;
  try {
    projectUrl = new URL(supabaseUrl);
  } catch {
    throw new Error("Invalid Supabase URL.");
  }
  if (
    projectUrl.protocol !== "https:" ||
    projectUrl.username !== "" ||
    projectUrl.password !== ""
  ) {
    throw new Error("Invalid Supabase URL.");
  }

  const encodedPath = imagePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return new URL(
    `/storage/v1/object/public/${BUCKET_NAME}/${encodedPath}`,
    projectUrl,
  ).toString();
}

function priceText(pricePerCarton: number): string {
  return `฿${new Intl.NumberFormat("th-TH", {
    maximumFractionDigits: 2,
  }).format(pricePerCarton)} / ลัง`;
}

function stockText(stockCartons: number): string {
  return stockCartons > 0
    ? `พร้อมขาย · สต็อก ${stockCartons} ลัง`
    : "สินค้าหมด · สต็อก 0 ลัง";
}

function productBubble(
  product: Product,
  options: ProductFlexOptions,
): messagingApi.FlexBubble {
  if (!product.isActive) {
    throw new Error("Inactive product cannot be rendered.");
  }

  const hero: messagingApi.FlexImage | undefined = product.imagePath
    ? {
        type: "image",
        url: publicImageUrl(options.supabaseUrl, product.imagePath),
        size: "full",
        aspectRatio: "1:1",
        aspectMode: "cover",
        backgroundColor: "#F3F4F6",
      }
    : undefined;

  const bodyContents: messagingApi.FlexComponent[] = [
    {
      type: "text",
      text: product.name,
      weight: "bold",
      size: "lg",
      color: "#111827",
      wrap: true,
      maxLines: 2,
    },
  ];
  if (product.packageSize) {
    bodyContents.push({
      type: "text",
      text: product.packageSize,
      size: "sm",
      color: "#6B7280",
      wrap: true,
      maxLines: 2,
    });
  }
  bodyContents.push(
    {
      type: "text",
      text: priceText(product.pricePerCarton),
      weight: "bold",
      size: "xl",
      color: "#0F766E",
      margin: "md",
    },
    {
      type: "text",
      text: stockText(product.stockCartons),
      size: "sm",
      color: product.stockCartons > 0 ? "#15803D" : "#B91C1C",
      wrap: true,
    },
  );

  const footer: messagingApi.FlexBox | undefined =
    product.stockCartons > 0 &&
    product.sku.length <= 64 &&
    CART_SKU_PATTERN.test(product.sku)
      ? {
          type: "box",
          layout: "vertical",
          paddingAll: "16px",
          paddingTop: "0px",
          contents: [
            {
              type: "button",
              style: "primary",
              color: "#0F766E",
              height: "sm",
              action: {
                type: "message",
                label: "เพิ่มลงตะกร้า",
                text: `ใส่ตะกร้า ${product.sku}`,
              },
            },
          ],
        }
      : undefined;

  return {
    type: "bubble",
    size: "kilo",
    ...(hero ? { hero } : {}),
    body: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      paddingAll: "20px",
      contents: bodyContents,
    },
    ...(footer ? { footer } : {}),
  };
}

function altText(products: Product[]): string {
  const value = `สินค้า IRIS: ${products.map((product) => product.name).join(", ")}`;
  if (value.length <= MAX_ALT_TEXT_LENGTH) {
    return value;
  }

  let truncated = value.slice(0, MAX_ALT_TEXT_LENGTH - 1);
  const finalCodeUnit = truncated.charCodeAt(truncated.length - 1);
  if (finalCodeUnit >= 0xd800 && finalCodeUnit <= 0xdbff) {
    truncated = truncated.slice(0, -1);
  }
  return `${truncated}…`;
}

export function buildProductFlexMessage(
  products: Product[],
  options: ProductFlexOptions,
): messagingApi.FlexMessage {
  const selected = products.slice(0, MAX_PRODUCT_CARDS);
  if (selected.length === 0) {
    throw new Error("At least one product is required.");
  }

  const bubbles = selected.map((product) => productBubble(product, options));
  return {
    type: "flex",
    altText: altText(selected),
    contents:
      bubbles.length === 1
        ? (bubbles[0] as messagingApi.FlexBubble)
        : { type: "carousel", contents: bubbles },
  };
}
