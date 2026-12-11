# Spec: LINE Checkout Confirmation and Quotation PDF

## Objective

Make the LINE cash-on-delivery checkout complete after one explicit customer
confirmation, then return a secure, expiring link to a PDF quotation for the
created order. The database result, not model prose, is the source of truth for
order creation and quotation metadata.

LINE Messaging API cannot send PDF files as outbound message objects, so the
bot sends an HTTPS download link in the same reply instead.

## Approved Assumptions

- This remains cash on delivery (`cod`); no card or bank payment is collected.
- `ชำระเงิน`, `ยืนยันชำระเงิน`, `ยืนยันสั่งซื้อ`, and existing explicit
  checkout phrases confirm the current checkout.
- Short or common mistyped confirmations such as `ยืนยัน` and
  `ยืนยังสั่งซื้อ` are accepted only while server conversation state is
  `AWAITING_CHECKOUT_CONFIRMATION`.
- A confirmed message forces `checkout_cart`; the model cannot replace the
  transaction with another confirmation question.
- The quotation is an immutable view of the order snapshots already stored in
  `orders`, `order_items`, and `order_addresses`.
- The download URL expires after one hour and is scoped to both order ID and
  the signature-verified LINE user ID.
- Reuse the server-only `LINE_SESSION_SECRET` with a domain-separated HMAC;
  no new production secret is required.

## API Contract

`GET /api/v1/quotations/:orderId?token=<signed-token>` returns:

- `200 application/pdf` for a valid, unexpired owner-scoped token.
- `400 INVALID_REQUEST` for a malformed order ID or missing token.
- `401 UNAUTHORIZED` for an invalid, tampered, expired, or order-mismatched
  token.
- `404 QUOTATION_NOT_FOUND` if the token is valid but the owned order no
  longer exists.
- `500 QUOTATION_FAILED` for generic configuration, database, or rendering
  failures.

All responses are `Cache-Control: private, no-store`. PDF responses use an
attachment filename derived only from the validated order number.

## Quotation Contents

- IRIS DEMO heading and quotation/order number.
- Issue date, order status, and cash-on-delivery payment method.
- Recipient, phone, and immutable shipping-address snapshot.
- SKU, product name, carton quantity, unit price, and line total.
- Subtotal, discount, shipping fee, tax, and grand total in THB.
- Embedded Thai-capable font so customer and product text renders correctly.

## Security and Trust Boundaries

- LINE identity comes only from the signature-verified webhook.
- Model output never supplies an order ID, user ID, price, or quotation URL.
- The signed token uses HMAC-SHA-256, constant-time verification, strict UUID
  and LINE ID validation, an expiry, and a distinct signing domain.
- The service-role quotation RPC checks order ownership against
  `line_accounts.line_user_id`; it returns no cross-account data.
- The route logs no token, phone, address, or other customer PII.

## Tech Stack and Structure

- Next.js 16 Route Handler and TypeScript.
- Supabase PostgreSQL service-role RPC.
- OpenAI Responses API function calling for conversation interpretation.
- `pdf-lib` plus `@pdf-lib/fontkit` and packaged Noto Sans Thai TTF assets.

```text
src/lib/line/                         confirmation and reply integration
src/lib/quotation/                    token, data contract, PDF renderer
src/app/api/v1/quotations/[orderId]/  protected PDF download route
supabase/migrations/                  owner-scoped quotation RPC
supabase/tests/                       ownership and snapshot assertions
```

## Commands

```bash
npm run test:unit
npm run typecheck
npm run lint
npm run build
npm audit --audit-level=high
```

Database verification uses `DATABASE_URL` without printing it:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/line_quotation.sql
```

## Testing Strategy

- Regression-test natural checkout confirmation variants and context gating.
- Prove the first model round is forced to call `checkout_cart` when confirmed.
- Unit-test token round trip, tampering, expiry, and order mismatch.
- Unit-test strict quotation RPC mapping and protected route errors.
- Generate a representative Thai quotation, extract text, render it to PNG,
  and visually inspect the latest output.
- SQL-test owner access, cross-account isolation, snapshots, and grants.

## Tasks

- [x] Fix and regression-test the one-confirmation checkout gate.
- [x] Expose validated created-order metadata outside model prose.
- [x] Add signed quotation links and owner-scoped quotation data RPC.
- [x] Generate and visually verify the Thai PDF quotation.
- [x] Connect the secure PDF link to the LINE order confirmation reply.
- [x] Migrate and run database, unit, type, lint, build, and visual checks.
- [x] Commit after final review.
- [ ] Push after user approval.

## Boundaries

- Always re-read immutable order snapshots and verify ownership server-side.
- Never expose a public permanent quotation URL or store payment-card data.
- Never treat saving an address as checkout confirmation.
- Online payment, tax invoices, payment slips, and order cancellation are out
  of scope.

## Success Criteria

- One valid confirmation creates exactly one COD order without another prompt.
- Bare `ยืนยัน` cannot create an order outside a pending checkout.
- A successful LINE reply contains the database order number, total, and a
  working one-hour PDF quotation link.
- A forged, expired, cross-user, or path-mismatched link cannot read the PDF.
- Thai recipient, address, and product text render legibly in the PDF.
