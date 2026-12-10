# Spec: LIFF Product Catalog

## Objective

Add a customer product catalog at `/liff/products` with a `/products` alias.
Products are grouped and filterable by category through a left sidebar that can
be shown or hidden. The catalog is responsive for both LIFF mobile and desktop
browsers.

## Approved Assumptions

- The canonical page is `/liff/products`; `/products` redirects to it.
- Only active products are returned. Active products with zero stock remain
  visible and are labelled unavailable.
- Category filtering is client-side because the catalog is bounded to 100 rows.
- The catalog is read-only in this slice. Adding to cart from product cards,
  product-detail routes, images, pagination, and search are deferred.
- The existing `products.category` and seed data are sufficient; no database
  schema change or migration is needed.
- Work remains local: do not push, deploy, or change LINE Console settings.

## Tech Stack

- Next.js 16.5 App Router and Route Handlers.
- React 19.3 client components and Tailwind CSS 4.3.
- Official `@line/liff` 2.32 authentication shared with cart and checkout.
- Supabase JavaScript 2.120 with the existing server-only secret.

## Commands

```bash
npm run test:unit
npm run typecheck
npm run lint
npm run build
npm audit --audit-level=high
```

## API Contract

### `GET /api/v1/products`

Requires the signed `iris_line_session` cookie. The client supplies no LINE user
ID and no database filter expression.

Success:

```json
{
  "data": {
    "products": [
      {
        "sku": "IRIS-WATER-001",
        "name": "น้ำแร่ธรรมชาติ 600 มล. x 24 ขวด",
        "brand": "IRIS Pure",
        "category": "น้ำดื่ม",
        "description": "น้ำแร่ธรรมชาติรสนุ่มสำหรับดื่มประจำวัน",
        "packageSize": "600 มล. ต่อขวด",
        "pricePerCarton": 180,
        "stockCartons": 120,
        "isInStock": true
      }
    ],
    "categories": [
      { "name": "น้ำดื่ม", "productCount": 1 }
    ]
  }
}
```

- Products are ordered by category, name, then SKU.
- Null/blank categories map to `อื่น ๆ`.
- Database output is strictly validated and capped at 100 products.
- Missing/invalid session returns `401 UNAUTHORIZED`.
- Provider/database failures return generic `500 PRODUCT_CATALOG_FAILED`.
- Responses use `Cache-Control: no-store` because stock can change.

## UI Contract

- `/liff/products` authenticates through the shared LIFF flow before loading.
- Desktop starts with a visible 15-rem left sidebar; a labelled button collapses
  or restores it.
- Mobile starts with the sidebar closed; the category button opens an overlay
  drawer from the left. Escape, the close button, overlay click, or category
  selection closes it.
- Sidebar includes `สินค้าทั้งหมด` plus every category and product count.
- The selected category is conveyed by text, `aria-current`, and color.
- Product cards show category, name, brand, package, description, price per
  carton, and textual stock state.
- Loading, error, empty-catalog, and empty-filter states are explicit.
- Header provides a direct link to the cart.

## Threat Model

- **Spoofing:** derive the caller only from the signed HttpOnly LINE session.
- **Tampering:** accept no SQL/filter input; category selection filters the
  already validated response in memory.
- **Information disclosure:** return public product fields only; never expose
  search keywords, internal IDs, inactive products, or service credentials.
- **Denial of service:** cap the query and validated response at 100 rows.
- **XSS:** render database strings through React text nodes only.

## Project Structure

- `src/app/api/v1/products/route.ts` — authenticated catalog endpoint.
- `src/lib/liff/product-catalog.ts` — strict Supabase result adapter.
- `src/lib/liff/product-catalog-handler.ts` — HTTP/session boundary.
- `src/app/liff/products/**` — container, sidebar, grid, and page shell.
- `src/app/products/page.tsx` — short alias redirect.

## Code Style

Use small presentational components and explicit catalog state:

```tsx
const visibleProducts = selectedCategory === null
  ? catalog.products
  : catalog.products.filter((product) => product.category === selectedCategory);
```

Use semantic IRIS color variables, native buttons/links, one page `h1`, and no
inline HTML injection or new dependencies.

## Testing Strategy

- Unit-test database row validation, inactive/oversized/malformed responses,
  category normalization, counts, and deterministic ordering.
- Unit-test handler authorization, success envelope, no-store header, and
  generic provider errors.
- Unit-test LIFF `/products` destination allowlisting.
- Run full unit, type, lint, production build, audit, and local HTTP smoke tests.
- Inspect responsive UI and accessibility in a browser when the browser host is
  available; otherwise record the concrete blocker.

## Boundaries

### Always

- Validate every database field before returning or rendering it.
- Keep credentials and LINE identity server-side.
- Make the sidebar operable by keyboard and screen reader.
- Preserve cart, checkout, webhook, and product-question behavior.

### Ask First

- Add-to-cart actions, product details, images/storage, search, pagination, or
  customer-visible inactive products.
- Database changes, new dependencies, push, deploy, or LINE Console changes.

### Never

- Query Supabase from the browser with the secret key.
- Accept arbitrary database filters from the client.
- Render database text as HTML.
- Push or deploy this local-only change.

## Tasks

- [x] Add and test the bounded product catalog adapter.
- [x] Add and test the authenticated product catalog handler and route.
- [x] Build the responsive catalog, category sidebar, and `/products` alias.
- [x] Add `/products` to the LIFF path allowlist.
- [x] Run unit, type, lint, build, audit, smoke, and available browser checks.

## Verification Record

- Unit tests, typecheck, lint, production build, and high-severity dependency
  audit passed locally on 2026-12-10.
- Local HTTP smoke checks observed `/products` redirect to `/liff/products`,
  `/liff/products` return 200, and the unauthenticated API return 401.
- The configured browser access host was unavailable, so screenshot-based
  responsive inspection could not be completed in this environment.

## Success Criteria

- `/liff/products` and `/products` no longer return 404 locally.
- Product data comes from Supabase and inactive products are never returned.
- Category counts and filtering are correct.
- Sidebar is visible/collapsible on desktop and an accessible drawer on mobile.
- The page works at 320 px and desktop widths without horizontal overflow.
- Existing cart, checkout, LINE webhook, and product-Q&A tests remain green.
