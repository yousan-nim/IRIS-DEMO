# Spec: LINE Shopping Cart

## Objective

Allow a customer to press an **ใส่ตะกร้า** action on a LINE product card and
add one carton of the referenced product to a server-side cart owned by that
LINE user.

The existing signed LINE webhook remains the only HTTP boundary. The service
must derive the owner from `event.source.userId`; it must not expose an endpoint
that accepts a caller-supplied LINE user ID.

## Assumptions

- The card action sends exact text in the form `ใส่ตะกร้า <SKU>`, for example
  `ใส่ตะกร้า IRIS-WATER-001`.
- Each action adds one carton.
- A LINE account has at most one active cart.
- Adding to a cart does not reserve or decrement product stock. Stock is checked
  again when an order is confirmed.
- The existing webhook claim prevents concurrent workers, and a database
  mutation record makes the cart change idempotent across failed-event retries.

## Tech Stack

- Next.js 16.5.1 Route Handler and existing LINE webhook runtime.
- Official LINE Node.js Messaging API SDK.
- Supabase JavaScript 2.120 and PostgreSQL RPC.
- Node.js built-in test runner and transaction-based SQL tests.

## Commands

```bash
npm run test:unit
npm run typecheck
npm run lint
npm run build
```

## HTTP Contract

`POST /api/v1/line/webhook`

1. Read the raw body and verify `x-line-signature` before parsing JSON.
2. Accept a one-to-one LINE text event only after the existing strict contract
   validation succeeds.
3. Atomically claim the event by `webhookEventId` before scheduling work.
4. Route an exact `ใส่ตะกร้า <SKU>` command to the cart service before any LLM
   call.
5. Use `event.source.userId` from the verified event as the cart owner.
6. Reply through the event reply token and persist the generic processing result.

There is no additional public cart endpoint in this increment.

## Command Contract

- Leading and trailing whitespace around the whole message is ignored.
- The keyword and single separating space must otherwise be exact.
- SKU is normalized to uppercase and must match the existing IRIS SKU pattern.
- Free-form text such as `ช่วยใส่ตะกร้า...` remains a product question and does
  not mutate a cart.

## Database

### `line_carts`

- Internal UUID primary key.
- Required `line_account_id` owner.
- Status constrained to `active`, `converted`, or `abandoned`.
- A partial unique index enforces one active cart per LINE account.
- Created and updated timestamps.

### `line_cart_items`

- Composite primary key of cart and product.
- Positive carton quantity.
- Created and updated timestamps.
- Product price is not copied into the cart. The displayed cart total uses the
  current product price; the existing order workflow snapshots price at order
  creation.

### `line_cart_mutations`

- Uses `webhook_event_id` as its primary key and audit/idempotency key.
- Stores the first cart RPC outcome so a retry returns the same result without
  applying the quantity change again.
- References the verified LINE account and claimed webhook event.

### `add_line_cart_item_once`

A server-only, security-definer RPC that:

1. Validates bounded webhook event ID, LINE user ID, SKU, and quantity inputs.
2. Verifies that the claimed event belongs to the supplied LINE user.
3. Serializes calls for the same webhook event and returns its saved outcome when
   it has already run.
4. Locks and validates the active product and current stock.
5. Creates or reuses the user's active cart under a database uniqueness guard.
6. Locks the cart, increments the product quantity, and rejects quantities above
   current stock.
7. Saves and returns a small typed result with outcome, product details, quantity,
   total cart quantity, and current cart total.

The RPC and both tables are available to `service_role` only. `anon` and
`authenticated` receive no direct access.

## Reply Contract

- Added: confirm the product, the resulting item quantity, total cartons, and
  current total in baht.
- Product missing/inactive: return a generic unavailable message.
- Insufficient stock: return a generic stock message without changing the cart.
- Unexpected database failure: return a generic retry-later message and persist
  `CART_UPDATE_FAILED`; never fall through to the LLM.

## Project Structure

- `src/lib/line/cart.ts` — exact command parsing, RPC response validation, and
  cart-domain types.
- `src/lib/line/process-product-question.ts` — cart command routing and LINE
  reply formatting before the existing LLM path.
- `src/lib/line/runtime.ts` — server-only Supabase RPC wiring.
- `supabase/migrations/*_line_cart*.sql` — schema, atomic add-item RPC, and
  webhook-level mutation idempotency.
- `supabase/tests/line_carts.sql` — transaction-based database behavior tests.

## Testing Strategy

- Unit-test exact command parsing and rejection of ambiguous text.
- Unit-test strict RPC response validation and provider-error wrapping.
- Unit-test that a cart command calls the cart adapter and never calls the LLM.
- Unit-test added, unavailable, insufficient-stock, and unexpected-error replies.
- SQL-test one active cart, quantity increment, totals, stock limits, inactive
  products, unchanged inventory, and role grants.
- SQL-test that calling the cart RPC twice with the same `webhookEventId` returns
  the saved result and increments quantity only once.

## Security Boundaries

- Trust a LINE user ID only after raw-body signature verification.
- Never accept cart ownership from request JSON outside the signed LINE event.
- Validate command and RPC result shapes; never use LLM output for mutations.
- Use parameterized Supabase RPC calls and a fixed-schema database function.
- Keep Supabase secret and LINE credentials server-only and out of logs.
- Serialize cart changes and enforce uniqueness/stock limits in PostgreSQL.
- Return generic errors without exposing database or provider details.

## Success Criteria

- `ใส่ตะกร้า IRIS-WATER-001` adds one carton for the verified LINE user.
- A second distinct button event increments the same item in the same active cart.
- A retry or redelivery of the same webhook event cannot add a second carton,
  including when the first LINE reply failed after the database committed.
- Inactive, missing, or insufficient-stock products do not mutate the cart.
- A cart command never invokes OpenAI.
- Inventory remains unchanged until the existing order-confirmation workflow.
- Unit tests, SQL tests, lint, typecheck, and production build pass.

## Deferred

- View, remove, and set-quantity commands.
- LIFF cart UI and LINE Login account linking.
- Checkout, address selection, and conversion into an order.
- Price/stock reservation and cart expiration cleanup.
