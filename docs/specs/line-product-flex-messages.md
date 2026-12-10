# Spec: LINE Product Flex Messages and Storage Images

## Objective

When a customer asks about a product in LINE, keep product discovery grounded in
Supabase and reply with a LINE Flex Message built by the backend. Each card shows
the latest name, package, price, stock state, and a Storage-hosted product image.
Only an active product with stock can render the `เพิ่มลงตะกร้า` message action.

The exact `ดูสินค้า` keyword remains owned by LINE OA Manager and is still
skipped by the webhook to prevent duplicate replies.

## Approved Assumptions

- A reply contains at most five deduplicated product cards.
- One product uses a Flex bubble; multiple products use a Flex carousel.
- Out-of-stock active products remain visible but have no cart button.
- Inactive products never come from `search_products` and never appear in Flex.
- `product-images` is a public-read bucket because LINE fetches hero images
  without a Supabase session. Upload, update, list, and delete remain server-only.
- Images are JPEG, square, no larger than 1024 x 1024 and 1 MB each.
- The existing plain-text LLM answer remains the persisted event answer. If the
  grounded result has products, the outbound LINE reply is Flex; otherwise it is
  the existing text reply.
- Rich Message IDs from OA Manager are not used by the Messaging API reply.

## Tech Stack and Sources

- Next.js 16.5.1 and TypeScript 5.
- `@line/bot-sdk` 11.5.0.
- `@supabase/supabase-js` 2.120.0.
- LINE reply messages use the webhook `replyToken` and message objects:
  https://developers.line.biz/en/docs/messaging-api/sending-messages
- Flex carousel, image, button, and message-action limits:
  https://developers.line.biz/en/reference/messaging-api/#flex-message
- Supabase public bucket behavior and public URLs:
  https://supabase.com/docs/guides/storage/buckets/fundamentals
  https://supabase.com/docs/guides/storage/serving/downloads
- Bucket creation and restrictions:
  https://supabase.com/docs/guides/storage/buckets/creating-buckets

## Data Contract

`public.products` gains nullable `image_path`. Seeded products use deterministic
paths under the `product-images` bucket:

```text
products/iris-water-001.jpg
products/iris-tea-001.jpg
products/iris-coffee-001.jpg
products/iris-juice-001.jpg
products/iris-snack-001.jpg
```

`public.search_products` adds `image_path` and `is_active` to its result. The
TypeScript adapter rejects malformed paths and any row where `is_active` is not
exactly `true`.

## Message Contract

```ts
type ProductReply = {
  text: string;
  products: Product[];
};
```

- Empty `products` sends one text message.
- Non-empty `products` sends one Flex message.
- Hero URLs are generated only from the configured Supabase project URL and a
  validated database object path; no user or model-provided URL is fetched.
- Button text is exactly `ใส่ตะกร้า <SKU>` and stays within LINE limits.
- Flex `altText` is bounded and safe for notifications.

## Threat Model

- **Spoofing:** webhook signature verification remains mandatory before trusting
  `replyToken` or LINE user ID.
- **Tampering:** LLM tool arguments and database rows remain strictly validated;
  SKU and object path are allowlisted before entering the Flex payload.
- **Information disclosure:** public images contain no secrets or customer data;
  service keys stay server-side.
- **Denial of service:** cap cards at five, tool calls at existing limits, Flex
  output below LINE's 50 KB carousel limit, and images at 1 MB.
- **Excessive agency:** the message action only emits text. The existing backend
  cart command performs stock and availability checks before mutation.

## Commands

```bash
npm run test:unit
npm run typecheck
npm run lint
npm run build
npm audit --audit-level=high
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261210020000_product_images.sql
node --env-file=.env.local scripts/sync-product-images.mjs
```

## Tasks

- [ ] Add migration, rollback, seed paths, and SQL tests.
- [ ] Generate five product images and add an idempotent Storage sync script.
- [ ] Extend the product-search tool contract with safe image metadata.
- [ ] Build and test Flex bubble/carousel formatting.
- [ ] Let the LINE worker choose Flex for grounded product results.
- [ ] Migrate the configured database and upload/verify Storage objects.
- [ ] Run the complete verification suite and review the final diff.

## Boundaries

- Always validate database image paths and generate URLs server-side.
- Always preserve the exact OA Manager skip behavior for `ดูสินค้า`.
- Never place credentials, signed URLs, or customer data in product images.
- Never use model output as a price, stock value, SKU, URL, or cart mutation.
- Ask before replacing OA Manager keyword behavior or making the bucket private.

## Success Criteria

- Seeded products have a valid `image_path` and matching Storage object.
- Product questions with matches send valid Flex JSON through the existing reply
  API; zero matches still send text.
- In-stock active cards contain the cart message action; out-of-stock cards do
  not.
- Existing add-to-cart, duplicate-event, rate-limit, and error behavior passes.
- Migration, SQL assertions, unit tests, lint, typecheck, build, and audit pass.
