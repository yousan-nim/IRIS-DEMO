import assert from "node:assert/strict";
import test from "node:test";
import type { Product } from "../../app/api/llm/tools/search-products.ts";
import { buildProductFlexMessage } from "./product-flex.ts";

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 1,
    sku: "IRIS-WATER-001",
    name: "น้ำแร่ธรรมชาติ 600 มล. x 24 ขวด",
    brand: "IRIS Pure",
    category: "น้ำดื่ม",
    description: "น้ำแร่ธรรมชาติ",
    packageSize: "600 มล. ต่อขวด",
    unitsPerCarton: 24,
    ingredients: "น้ำแร่ธรรมชาติ 100%",
    allergenInformation: null,
    storageInstructions: "เก็บในที่แห้งและเย็น",
    countryOfOrigin: "ประเทศไทย",
    pricePerCarton: 180,
    stockCartons: 120,
    stockCheckedAt: "2026-12-10T00:00:00.000Z",
    imagePath: "products/iris-water-001.jpg",
    isActive: true,
    ...overrides,
  };
}

test("builds one product bubble with a public Storage image and cart action", () => {
  const message = buildProductFlexMessage([product()], {
    supabaseUrl: "https://project-ref.supabase.co/",
  });

  assert.equal(message.type, "flex");
  assert.equal(message.altText, "สินค้า IRIS: น้ำแร่ธรรมชาติ 600 มล. x 24 ขวด");
  assert.equal(message.contents.type, "bubble");

  const bubble = message.contents;
  assert.equal(bubble.hero?.type, "image");
  assert.equal(
    bubble.hero?.type === "image" ? bubble.hero.url : null,
    "https://project-ref.supabase.co/storage/v1/object/public/product-images/products/iris-water-001.jpg",
  );
  assert.deepEqual(bubble.footer?.contents, [
    {
      type: "button",
      style: "primary",
      color: "#0F766E",
      height: "sm",
      action: {
        type: "message",
        label: "เพิ่มลงตะกร้า",
        text: "ใส่ตะกร้า IRIS-WATER-001",
      },
    },
  ]);
  assert.match(JSON.stringify(bubble.body), /฿180 \/ ลัง/);
  assert.match(JSON.stringify(bubble.body), /พร้อมขาย · สต็อก 120 ลัง/);
});

test("builds a carousel, caps it at five cards, and omits cart for no stock", () => {
  const products = Array.from({ length: 7 }, (_, index) =>
    product({
      id: index + 1,
      sku: `IRIS-TEST-00${index + 1}`,
      name: `สินค้า ${index + 1}`,
      imagePath: index === 1 ? null : `products/iris-test-00${index + 1}.jpg`,
      stockCartons: index === 1 ? 0 : 10,
    }),
  );
  const message = buildProductFlexMessage(products, {
    supabaseUrl: "https://project-ref.supabase.co",
  });

  assert.equal(message.contents.type, "carousel");
  if (message.contents.type !== "carousel") {
    assert.fail("expected a carousel");
  }
  assert.equal(message.contents.contents.length, 5);
  assert.equal(message.contents.contents[1]?.hero, undefined);
  assert.equal(message.contents.contents[1]?.footer, undefined);
  assert.match(
    JSON.stringify(message.contents.contents[1]?.body),
    /สินค้าหมด · สต็อก 0 ลัง/,
  );
});

test("rejects empty replies, inactive products, unsafe paths, and non-HTTPS URLs", () => {
  assert.throws(
    () =>
      buildProductFlexMessage([], {
        supabaseUrl: "https://project-ref.supabase.co",
      }),
    /product/i,
  );
  assert.throws(
    () =>
      buildProductFlexMessage([product({ isActive: false })], {
        supabaseUrl: "https://project-ref.supabase.co",
      }),
    /product/i,
  );
  assert.throws(
    () =>
      buildProductFlexMessage(
        [product({ imagePath: "../private/key.jpg" })],
        { supabaseUrl: "https://project-ref.supabase.co" },
      ),
    /image/i,
  );
  assert.throws(
    () =>
      buildProductFlexMessage([product()], {
        supabaseUrl: "http://project-ref.supabase.co",
      }),
    /Supabase URL/i,
  );
  assert.throws(
    () =>
      buildProductFlexMessage([product()], {
        supabaseUrl: "https://user:secret@project-ref.supabase.co",
      }),
    /Supabase URL/i,
  );
});

test("does not render a cart action for a SKU the cart parser cannot accept", () => {
  const message = buildProductFlexMessage(
    [product({ sku: "CUSTOM WATER 1" })],
    { supabaseUrl: "https://project-ref.supabase.co" },
  );

  assert.equal(message.contents.type, "bubble");
  if (message.contents.type !== "bubble") {
    assert.fail("expected a bubble");
  }
  assert.equal(message.contents.footer, undefined);
});
