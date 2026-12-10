# Spec: LIFF Checkout

## Objective

Add a mobile-first checkout at `/liff/checkout` and a clear cart action that
navigates to it. A verified LINE customer can review the live cart, enter a
Thai shipping address, and place a cash-on-delivery order exactly once.

This slice completes order placement only. Online payment, saved address books,
shipping calculation, coupons, and order tracking remain out of scope.

## Approved Assumptions

- Payment method is cash on delivery (`cod`) and starts as `unpaid`.
- Shipping fee, tax, and discount are zero for this demo.
- Checkout confirms the order immediately, deducts stock through the existing
  order workflow, and marks the source LINE cart as `converted`.
- The submitted shipping address is stored only as the immutable order snapshot.
- The LINE session remains the customer identity; the client never submits a
  LINE user ID, product price, product ID, or order total.
- The LINE Developers Console Endpoint URL will be changed from `/liff/cart` to
  `https://iris.yousan-nim.com/liff`, because both cart and checkout must be at
  or below the LIFF endpoint path.

## Tech Stack

- Next.js 16.5 App Router and Route Handlers.
- React 19.3 client components and Tailwind CSS 4.3.
- Official `@line/liff` 2.32 SDK.
- Supabase JavaScript 2.120 and PostgreSQL security-definer RPCs.
- Existing signed, one-hour LINE application session.

## Commands

```bash
npm run test:unit
npm run typecheck
npm run lint
npm run build
npm audit --audit-level=high
```

Database verification uses:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/liff_checkout.sql
```

## User Flow

1. The customer opens the cart and taps **ดำเนินการชำระเงิน**.
2. `/liff/checkout` initializes LIFF, exchanges the LINE ID token for the
   existing application session, and loads the current cart.
3. The page displays server-derived items and totals plus the shipping form.
4. The customer chooses the fixed COD method and submits.
5. The server derives the LINE account from the signed cookie, validates the
   form, and calls one service-only database transaction.
6. PostgreSQL locks the cart products and cart, rechecks stock, creates and
   confirms the order, deducts stock, and converts the cart.
7. The page displays the order number and confirmed total.

## API Contract

### `POST /api/v1/orders`

Authentication comes only from `iris_line_session`. The request must be
same-origin JSON and smaller than 8 KB.

```json
{
  "requestId": "10000000-0000-4000-8000-000000000001",
  "recipientName": "สมชาย ใจดี",
  "phone": "0812345678",
  "addressLine1": "99 ถนนสุขุมวิท",
  "addressLine2": "อาคาร A ชั้น 2",
  "subdistrict": "คลองเตย",
  "district": "คลองเตย",
  "province": "กรุงเทพมหานคร",
  "postalCode": "10110",
  "notes": "โทรก่อนจัดส่ง"
}
```

`addressLine2` and `notes` may be an empty string; all other fields are required.
Unknown fields are rejected. The API accepts no pricing or product fields.

Success returns `201`:

```json
{
  "data": {
    "orderId": "20000000-0000-4000-8000-000000000001",
    "orderNumber": "ORD-20261210-00000001",
    "status": "confirmed",
    "paymentMethod": "cod",
    "totalThb": 360,
    "placedAt": "2026-12-10T12:00:00.000Z"
  }
}
```

Errors retain the existing envelope:

```json
{ "error": { "code": "EMPTY_CART", "message": "ไม่มีสินค้าในตะกร้า" } }
```

Status mapping:

- `400 INVALID_REQUEST` — malformed JSON, unknown fields, or invalid address.
- `401 UNAUTHORIZED` — missing, expired, or forged application session.
- `403 FORBIDDEN` — cross-origin submission.
- `409 EMPTY_CART`, `PRODUCT_UNAVAILABLE`, or `INSUFFICIENT_STOCK`.
- `429 RATE_LIMITED` — too many order attempts by the same LINE account.
- `500 ORDER_CREATE_FAILED` — generic database/unexpected failure.

## Database Contract

- `orders.line_account_id` records LINE ownership without manufacturing an
  `auth.users` identity.
- `orders.source_line_cart_id` provides an audit link and is unique, so one
  cart cannot create multiple orders.
- `line_order_requests` maps a client-generated UUID to its order. Replaying the
  same UUID for the same LINE account returns the original order.
- `create_line_order_from_cart(...)` is executable by `service_role` only.
- The RPC validates and trims all PII, obtains all product data from the active
  cart, and performs the checkout in one transaction.
- Lock order is products by ID, then cart, matching existing cart mutations and
  avoiding reverse-order deadlocks.
- Existing order triggers continue to own snapshots, totals, history, stock
  movements, and status-transition enforcement.

## Threat Model

- **Spoofing:** verify the signed HttpOnly LINE session; never accept user IDs.
- **Tampering:** ignore all client pricing/product data and re-read the cart.
- **Repudiation:** retain order status history, source cart, and request UUID.
- **Information disclosure:** return no address in the success body and use
  generic internal errors.
- **Denial of service:** cap the request body and apply a per-account limiter.
- **Elevation:** expose the checkout RPC only to the server service role.
- **Duplicates:** serialize the request UUID and source cart transactionally.

## Project Structure

- `src/app/liff/checkout/**` — checkout page, container, form, and states.
- `src/app/liff/cart/**` — checkout navigation from the existing cart.
- `src/app/api/v1/orders/route.ts` — authenticated order creation.
- `src/lib/liff/checkout*.ts` — contracts, database adapter, and HTTP handler.
- `src/lib/liff/browser-*.ts` — shared LIFF authentication and client API code.
- `supabase/migrations/*_liff_checkout.sql` — additive order integration.
- `supabase/tests/liff_checkout.sql` — transactional integration coverage.

## Code Style

Use strict boundary validation and discriminated business outcomes:

```ts
const result = await dependencies.createOrder({ lineUserId, ...checkout });
if (result.outcome === "INSUFFICIENT_STOCK") {
  return apiError(409, "INSUFFICIENT_STOCK", "สินค้าในสต็อกไม่เพียงพอ");
}
```

The UI uses semantic IRIS color variables, native form controls, visible labels,
one `h1`, mobile-first spacing, and explicit loading, error, empty, submitting,
and success states.

## Testing Strategy

- Unit-test strict checkout input parsing and unknown-field rejection.
- Unit-test session ownership, same-origin enforcement, rate limiting, stable
  business errors, and the success envelope.
- Unit-test RPC output parsing and generic provider failures.
- SQL-test order snapshots, totals, stock deduction, cart conversion,
  idempotent replay, empty/insufficient carts, ownership, and grants.
- Run typecheck, lint, production build, audit, HTTP smoke tests, and browser
  checks when the browser host and real LIFF configuration are available.

## Boundaries

### Always

- Recheck price, availability, and stock in the database transaction.
- Derive ownership from the signed LINE session.
- Store only the submitted shipping snapshot needed to fulfill the order.
- Keep the existing customer/Supabase-auth order flow working.

### Ask First

- Online payment, shipping provider integration, saved address books, coupons,
  tax invoices, or changing fulfillment statuses beyond confirmation.
- Push, production deploy, or LINE Console changes.

### Never

- Trust totals, prices, stock, product IDs, or LINE IDs from the browser.
- Store card data or LINE tokens.
- Log shipping PII or expose it in generic errors.
- Create a synthetic Supabase auth user for a LINE-only customer.

## Tasks

- [x] Add and SQL-test the LINE checkout transaction and rollback.
- [x] Add and unit-test the checkout adapter and HTTP handler.
- [x] Add the order route and broaden the signed cookie path to `/api/v1`.
- [x] Share LIFF browser authentication across pages and add `/liff` entry.
- [x] Build the checkout page and cart navigation.
- [x] Run database, unit, type, lint, build, audit, and HTTP smoke checks.
- [ ] Complete the live LINE login and visual browser check after production
  LIFF configuration is available and the browser automation host works.

## Success Criteria

- `/liff/checkout` no longer returns 404 after deployment.
- Cart has a clear checkout button and checkout has a clear back action.
- A valid LINE customer can place one confirmed COD order from one active cart.
- Replaying the same request does not duplicate the order or stock deduction.
- Invalid sessions, origins, bodies, foreign identities, and prices are rejected.
- Insufficient or inactive stock leaves the cart and inventory unchanged.
- Existing LINE cart and Supabase-auth customer order tests remain green.

## Deferred

- Online payment and payment webhooks.
- Saved LINE address book and address autocomplete.
- Shipping-fee calculation, coupons, taxes, and invoices.
- Order history/tracking UI and notifications.
