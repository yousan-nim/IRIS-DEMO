# Spec: Customer profiles, addresses, and orders

## Objective

Add a secure single-store customer and order model on top of Supabase Auth and
the existing product catalogue. Customers manage their own profile and address
book. Customers can read only their own orders; staff members can read and
operate every order. Orders preserve customer, address, product, and price
snapshots for auditability.

## Assumptions

- `auth.users` remains the authentication source of truth.
- `public.staff_members` remains the staff authorization source of truth.
- The store uses THB and sells products in cartons.
- Stock is deducted when an order becomes `confirmed` and restored once when a
  confirmed or processing order becomes `cancelled`.
- This increment stores payment status, method, and reference only. A payment
  gateway and payment transaction ledger are out of scope.
- Guest checkout, multi-tenant organizations, coupons, and split shipments are
  out of scope.

## Tech stack and commands

- PostgreSQL 17-compatible SQL and Supabase Row Level Security.
- Apply locally: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f <migration>`
- Verify: run the SQL integration assertions against a disposable PostgreSQL
  database before applying to the hosted database.
- App checks: `npm run lint && npm run typecheck && npm run build`

## Project structure

- `supabase/migrations/` — forward-only tracked migrations.
- `supabase/rollback/` — explicit rollback scripts for pre-production recovery.
- `supabase/tests/` — SQL integration assertions for schema, RLS, and stock.
- `database.sql` — ignored local baseline/reference script.

## Data model

- `user_profiles` — one customer profile per `auth.users` row.
- `user_addresses` — private customer address book with independent shipping
  and billing defaults.
- `orders` — order lifecycle, payment summary, totals, customer snapshots, and
  optimistic-lock version.
- `order_addresses` — immutable shipping/billing address snapshots.
- `order_items` — immutable product, SKU, name, and price snapshots after the
  order leaves `pending`.
- `order_status_history` — append-only lifecycle audit trail.
- `stock_movements` — idempotent order confirmation/cancellation stock ledger.

## SQL style

Use snake_case names, schema-qualify relations in privileged functions, pin
`search_path` to an empty string, validate text and monetary values with check
constraints, and use `timestamptz` for timestamps.

```sql
create table public.example (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now()
);
```

## Security boundaries

- Always: enforce ownership in RLS and validate every status transition.
- Always: populate product and price snapshots from `public.products`, never
  from model or client-provided text.
- Always: preserve order history after an auth user is removed.
- Ask first: changing stock timing, exposing customer PII to non-staff, or
  adding payment-provider data.
- Never: expose address-book rows across customers or allow direct client
  mutation of totals, status history, or stock movements.

## Testing strategy

Integration tests must prove:

- Profile creation and profile/address ownership policies.
- Customers cannot read another customer's address or order.
- Staff can read orders but not a customer's private address book.
- Item snapshots use the database product price.
- Order totals recalculate from items.
- Items cannot change after confirmation.
- Confirmation fails on insufficient stock and succeeds atomically otherwise.
- Cancellation restores stock exactly once.
- Invalid order status transitions fail.

## Success criteria

- The migration applies atomically to a database containing the existing
  `staff_members` and `products` tables.
- All new public tables have RLS enabled and least-privilege grants.
- All integration assertions pass on PostgreSQL 17.
- The hosted migration is recorded and post-migration read checks pass.
- No credential or connection string is committed or printed.

## Open questions deferred to later increments

- Payment gateway and refunds ledger.
- Tax and coupon calculation rules.
- Guest checkout and multi-tenant data isolation.
- Multi-package shipment and fulfillment events.
