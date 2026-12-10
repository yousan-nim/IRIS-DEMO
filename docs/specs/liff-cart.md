# Spec: LIFF Cart

## Objective

Provide a mobile-first cart page at `/liff/cart` that opens inside LINE or an
external browser, identifies the customer through a verified LINE ID token, and
allows that customer to view, change, and remove items from their existing IRIS
LINE cart.

The page is compatible with a LIFF app created under either a LINE Login channel
or a LINE MINI App channel. Channel creation and review remain manual Console
steps because they require the owner's LINE account.

## Assumptions

- The LIFF/LINE MINI App channel and Messaging API channel are created under the
  same LINE provider, so the verified LINE user IDs match.
- The existing webhook remains the quickest way to add one carton from a product
  card. This increment does not add a product catalogue to LIFF.
- Cart quantity changes do not reserve or decrement inventory. The order workflow
  will recheck and deduct stock when an order is confirmed.
- Checkout, address capture, payment, and order creation are deferred.
- The user has approved the authentication flow, new server APIs, dependency,
  and additive database migration by requesting the LIFF implementation.

## Tech Stack

- Next.js 16.5.1 App Router and Route Handlers.
- React 19.3.1 and Tailwind CSS 4.3.3.
- Official `@line/liff` v2 SDK loaded only in the client component.
- Supabase JavaScript 2.120 and PostgreSQL security-definer RPCs.
- Node.js `crypto` for a short-lived signed application session cookie.

## Commands

```bash
npm run dev
npm run test:unit
npm run typecheck
npm run lint
npm run build
npm audit --audit-level=high
```

## User Flow

1. A LINE card or Rich Menu URI action opens the LIFF URL for `/liff/cart`.
2. The client initializes LIFF with automatic login in an external browser.
3. The client sends the raw ID token once to `POST /api/v1/auth/line`.
4. The server verifies the token with LINE, derives `sub`, touches the matching
   `line_accounts` row, and issues a one-hour application session cookie.
5. The client loads `GET /api/v1/cart`.
6. The customer can set a quantity with `PATCH` or remove an item with `DELETE`.
7. The UI refreshes from the server after every successful mutation.

## Authentication Contract

### `POST /api/v1/auth/line`

Request:

```json
{ "idToken": "<raw-line-id-token>" }
```

- Requires a same-origin JSON request with a body below 8 KB.
- Verifies the token through LINE's fixed verification endpoint with the expected
  LINE Login/LINE MINI App channel ID.
- Validates the returned issuer, audience, expiry, and LINE user ID shape.
- Never logs or stores the raw ID token.
- Applies a best-effort per-instance limit of 20 authentication attempts per
  source address per minute. Distributed limiting remains deferred.
- Sets `iris_line_session` as `HttpOnly`, `SameSite=Lax`, and `Secure` in
  production. The cookie is scoped to `/api/v1` for cart and order APIs and
  expires after one hour.

Success:

```json
{ "data": { "authenticated": true } }
```

## Cart API Contract

All cart routes require a valid application session. The server derives the
LINE user ID from that session; no cart endpoint accepts a caller-provided user
ID.

### `GET /api/v1/cart`

Returns the active cart and its bounded item list:

```json
{
  "data": {
    "items": [
      {
        "sku": "IRIS-WATER-001",
        "name": "น้ำแร่ธรรมชาติ",
        "packageSize": "600 มล. ต่อขวด",
        "unitPriceThb": 180,
        "quantityCartons": 2,
        "stockCartons": 120,
        "isAvailable": true,
        "lineTotalThb": 360
      }
    ],
    "totalQuantityCartons": 2,
    "totalThb": 360
  }
}
```

### `PATCH /api/v1/cart/items/:sku`

Request: `{ "quantityCartons": 1 }`, constrained to 1–999. Returns the refreshed
cart. Missing/inactive products and insufficient stock use stable conflict codes.

### `DELETE /api/v1/cart/items/:sku`

Removal is idempotent and returns the refreshed cart, including when the item is
already absent.

All errors use the existing envelope convention:

```json
{ "error": { "code": "UNAUTHORIZED", "message": "กรุณาเข้าสู่ระบบผ่าน LINE" } }
```

Status mapping: malformed input `400`, missing/invalid session `401`, missing
item `404` for PATCH only, unavailable/insufficient stock `409`, and unexpected
provider/database failures `500` with generic messages.

## Database Contract

- `ensure_line_account(text)` upserts the verified LINE user and updates
  `last_seen_at`.
- `get_line_cart(text)` returns at most 100 items from that user's active cart.
- `set_line_cart_item_quantity(text, text, integer)` locks product, cart, then
  item in the same order as webhook additions, sets an absolute quantity, or
  removes it when quantity is zero.
- Product availability and stock are checked atomically in PostgreSQL.
- The RPCs are executable by `service_role` only. `anon` and `authenticated`
  receive no access to cart tables or these functions.

## Project Structure

- `src/app/liff/cart/page.tsx` — server shell and public LIFF ID injection.
- `src/app/liff/cart/cart-client.tsx` — LIFF initialization and page state.
- `src/app/liff/cart/cart-view.tsx` — accessible cart presentation.
- `src/app/api/v1/auth/line/route.ts` — LINE token exchange.
- `src/app/api/v1/cart/**/route.ts` — authenticated cart resources.
- `src/lib/liff/session.ts` — signed short-lived application sessions.
- `src/lib/liff/line-auth.ts` — strict LINE token verification adapter.
- `src/lib/liff/cart.ts` — validated Supabase RPC adapter and public cart shape.
- `src/lib/liff/*-handler.ts` — testable HTTP boundary logic.
- `supabase/migrations/*_liff_cart.sql` — additive server-only RPCs.

## Code Style

Use typed discriminated errors at external boundaries and straightforward
dependency injection in handlers:

```ts
const result = await dependencies.setQuantity(lineUserId, sku, quantity);
if (result.outcome === "INSUFFICIENT_STOCK") {
  return apiError(409, "INSUFFICIENT_STOCK", "สินค้าในสต็อกไม่เพียงพอ");
}
```

UI uses the existing IRIS semantic colors, a compact mobile layout, native
buttons, visible labels, loading skeletons, and explicit error/empty states.

## Testing Strategy

- Unit-test session signing, expiry, tamper rejection, and configuration.
- Unit-test strict LINE verification-response parsing and generic provider errors.
- Unit-test cart RPC input/output validation and outcome mapping.
- Unit-test auth/cart handlers for request validation, authorization, response
  envelopes, and error mapping.
- SQL-test account creation, cart reads, quantity updates, removal, stock checks,
  inactive products, ownership isolation, and role grants.
- Run the production build and inspect the page in a browser. Live LINE login is
  deferred until valid LIFF configuration is provided.

## Boundaries

### Always

- Verify raw LINE tokens on the server and derive identity from the verification
  result.
- Validate every HTTP body, cookie, database result, and LINE response.
- Use server-only Supabase credentials for cart RPCs.
- Return generic errors and keep secrets/tokens out of logs.
- Preserve existing webhook cart behavior and database data.

### Ask First

- Checkout, payments, address collection, or creating an order.
- Publishing/reviewing the LINE MINI App or deploying/pushing the code.
- Changing existing LINE provider/channel ownership.

### Never

- Accept `lineUserId` from the LIFF client as authentication.
- Store a LINE ID token or service session in local storage.
- Expose `SUPABASE_SECRET_KEY`, session secret, or token verification details.
- Deduct stock while editing the cart.

## Tasks

- [x] Add and SQL-test server-only LIFF cart RPCs with rollback.
- [x] Add and unit-test LINE token verification and signed sessions.
- [x] Add and unit-test authenticated cart adapters and HTTP handlers.
- [x] Add the LIFF cart UI and configuration placeholders.
- [x] Run database, unit, type, lint, build, dependency, and HTTP smoke checks.
- [ ] Complete the live LINE login and visual browser check after a real LIFF ID
  is configured and the browser host is available.

## Success Criteria

- A valid LIFF ID token creates a short-lived HttpOnly application session.
- A forged user ID, token, cookie, cross-origin mutation, or malformed body is
  rejected without exposing internal details.
- The page shows only the verified user's active cart.
- Quantity updates cannot exceed live stock and do not change product inventory.
- Removing an item is idempotent.
- Loading, empty, error, unavailable-item, and populated-cart states are usable on
  a 320 px viewport and keyboard accessible.
- Existing LINE webhook/product Q&A behavior remains green.
- Database tests, unit tests, typecheck, lint, production build, and audit pass.

## Deferred

- Product catalogue and search inside LIFF.
- Checkout, address book, payment, order creation, and order tracking.
- Verified LINE MINI App review and service messages.
- Distributed auth rate limiting and persistent application sessions.
