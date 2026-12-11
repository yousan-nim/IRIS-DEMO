# Spec: LINE LLM Commerce Tools

## Objective

Extend the IRIS LINE assistant from product Q&A into a constrained commerce
agent. A verified LINE user can search products, inspect stock, add or reduce
cart items, inspect the cart total, save or edit one shipping address, and
create an order from the cart.

The model never receives authority to choose a LINE identity. The backend
derives `lineUserId` and `webhookEventId` from the signature-verified webhook
event and injects them into tool execution outside the model arguments.

In this increment, `checkout_cart` creates the existing confirmed cash-on-
delivery order. It does not charge a card, transfer money, generate a payment
link, or integrate a payment gateway.

## Assumptions Requiring Approval

1. Store one current shipping address per LINE account in a new server-only
   `line_shipping_addresses` table. This contains customer PII.
2. “จ่ายตัง” means create the existing COD order, not collect real payment.
3. Checkout requires an explicit confirmation phrase in the current user
   message. A tool call alone is not sufficient authorization.
4. If no address exists, return `ADDRESS_REQUIRED` and ask for recipient name,
   phone, address lines, subdistrict, district, province, and five-digit postal
   code. Saving an address does not place the order automatically; the user
   confirms checkout in the next message.
5. The exact card action `ใส่ตะกร้า <SKU>` keeps its existing deterministic
   fast path. Natural-language cart requests use the new tools.
6. Store only bounded conversation state for 30 minutes: the ordered SKUs most
   recently shown, the last intent, and an optional pending action. Do not store
   a full chat transcript.

## Tool Contract

### Existing tool

`search_products`

- Covers product search, product details, price, and stock questions.
- Remains read-only and grounded in `public.search_products`.
- No duplicate `get_product_details` or `get_product_stock` tools are added.

### New tools

`get_cart`

- Model arguments: strict empty object.
- Returns cart items, quantities, availability, total cartons, and total THB.

`add_to_cart`

- Model arguments: `{ sku, quantityCartons }`.
- Quantity is an integer from 1 through 99.
- Adds the quantity atomically and is idempotent per webhook event and SKU.

`remove_from_cart`

- Model arguments: `{ sku, quantityCartons }`.
- Reduces by the requested quantity atomically; reaching zero removes the row.
- Repeating the same webhook event cannot reduce the item twice.

`get_shipping_address`

- Model arguments: strict empty object.
- Returns `ADDRESS_REQUIRED` or the current address owned by this LINE account.

`save_shipping_address`

- Model arguments contain the complete normalized address:
  `recipientName`, `phone`, `addressLine1`, nullable `addressLine2`,
  `subdistrict`, `district`, `province`, and `postalCode`.
- Upserts only the verified LINE account's address.

`checkout_cart`

- Model arguments: strict empty object.
- Backend requires explicit checkout confirmation from the current user text.
- Returns `CONFIRMATION_REQUIRED`, `ADDRESS_REQUIRED`, cart conflicts, or the
  existing confirmed COD order.
- Uses a deterministic request ID derived from the webhook event so retries
  cannot create duplicate orders.

## Result Semantics

All results are discriminated objects with stable uppercase `outcome` values.
Provider and database errors become generic application errors and never expose
SQL, credentials, another LINE user ID, or another customer's data.

Examples:

```ts
type AddressResult =
  | { outcome: "FOUND"; address: ShippingAddress }
  | { outcome: "ADDRESS_REQUIRED" };

type CheckoutResult =
  | { outcome: "CREATED"; orderNumber: string; totalThb: number }
  | {
      outcome:
        | "CONFIRMATION_REQUIRED"
        | "ADDRESS_REQUIRED"
        | "EMPTY_CART"
        | "PRODUCT_UNAVAILABLE"
        | "INSUFFICIENT_STOCK";
    };
```

## Agent Integration

- Keep `answerProductQuestion()` and the staff product API product-only.
- Add a LINE-commerce answer method whose server context contains the verified
  LINE user ID, webhook event ID, and code-derived checkout confirmation flag.
- Register tools in a name-to-executor map; reject unknown function names and
  strictly validate every JSON argument before any RPC call.
- Keep parallel tool calls disabled and retain bounded rounds, calls, output
  tokens, and LINE rate limiting.
- Return an explicit response kind: `PRODUCT_CARDS`, `TEXT`, `CART_SUMMARY`,
  `ADDRESS_REQUIRED`, or `ORDER_CONFIRMATION`.
- Only `PRODUCT_CARDS` renders Flex. Product searches used internally to resolve
  a cart command do not leak into the outbound card list.
- Load unexpired conversation state before the model call. One prior SKU may be
  resolved for phrases such as “เอาสองลัง”; multiple prior SKUs require the
  model to ask which product unless the user identifies an item by name or
  ordinal.

## Data Model

Add `public.line_shipping_addresses`:

- `line_account_id uuid primary key` referencing `line_accounts(id)` with
  cascade delete.
- Bounded recipient, phone, address, administrative area, postal-code fields.
- `created_at` and `updated_at` timestamps.
- RLS enabled; no `anon` or `authenticated` access; `service_role` only.

Add `public.line_conversation_states`:

- One row per LINE account with ordered `last_product_skus`, bounded
  `last_intent`, nullable bounded `pending_action`, and `expires_at`.
- Context expires after 30 minutes and never contains message text, addresses,
  model output, or credentials.
- RLS enabled and service-role only.

Add security-definer RPCs with a fixed empty `search_path`:

- Read and upsert the caller's LINE shipping address.
- Read and save the caller's bounded conversation state.
- Apply idempotent signed cart deltas for natural-language add/remove commands.
- Checkout the verified LINE cart using the saved address and deterministic
  request ID.

Every RPC validates the LINE user format and proves the webhook event belongs
to that account before a mutation.

## Threat Model

- **Spoofing:** trust `lineUserId` only after LINE signature verification; it is
  never accepted from model arguments.
- **Tampering:** strict JSON schemas, SKU/quantity/address validation, and
  parameterized Supabase RPC arguments.
- **Repudiation/replay:** webhook-event idempotency for cart mutations and order
  creation; existing event persistence remains the audit trail.
- **Information disclosure:** address table and RPC grants are service-only;
  tool results expose only the current LINE account's data.
- **Denial of service:** existing per-user rate limit, bounded tools and items,
  maximum 99 cartons per mutation, and bounded text fields.
- **Excessive agency:** checkout needs code-derived explicit confirmation;
  saving or editing an address never creates an order by itself.

## Tech Stack

- Next.js 16, TypeScript, Node test runner.
- OpenAI Responses API strict function tools.
- Supabase PostgreSQL RPCs using the server-only secret key.
- LINE Messaging API webhook with raw-body signature verification.

No new dependency is required.

## Project Structure

```text
src/app/api/llm/factory.ts             agent orchestration
src/app/api/llm/tools/                 strict tool contracts and adapters
src/lib/line/                          verified LINE runtime context
supabase/migrations/                   schema and RPC migration
supabase/rollback/                     matching rollback
supabase/tests/                        SQL authorization/behavior assertions
docs/specs/                            approved behavior contract
```

## Code Style

Tools use a strict definition plus a validated executor:

```ts
const tool = {
  definition,
  async execute(argumentsJson: string) {
    const input = parseStrictInput(argumentsJson);
    return invokeValidatedRpc(input);
  },
};
```

External database rows are parsed into bounded discriminated unions before
they enter prompts or user-facing responses.

## Testing Strategy

- Unit tests first for every parser, RPC adapter, tool result, confirmation
  gate, tool registry, and LINE worker integration.
- SQL tests for ownership isolation, address upsert, cart replay safety,
  stock conflicts, missing-address checkout, and duplicate checkout retries.
- Regression tests keep product-only API behavior and the exact card-button
  fast path unchanged.
- Final verification runs unit tests, SQL assertions, typecheck, lint, build,
  and dependency audit.

## Commands

```bash
npm run test:unit
npm run typecheck
npm run lint
npm run build
npm audit --audit-level=high
```

Database migration and SQL test commands use the configured `DATABASE_URL`
without printing credentials.

## Tasks

- [x] Add and verify address, context, and idempotent commerce RPC migration and
      rollback.
- [x] Add strict cart, address, and checkout tool adapters with failing-first tests.
- [x] Refactor the factory to use an allowlisted tool registry while preserving
      the product-only method.
- [x] Connect verified LINE context and explicit checkout confirmation to the
      commerce agent.
- [x] Migrate the configured database and run SQL behavior/security assertions.
- [x] Run full verification and multi-axis code review.

## Boundaries

- Always validate model arguments and RPC rows; always scope mutations to the
  signature-verified LINE account; always make mutations replay-safe.
- Ask first before storing LINE address PII, changing COD to a real payment
  provider, or persisting conversation history.
- Never let the model choose a user ID, run SQL, charge money, or place an order
  without code-level confirmation.

## Success Criteria

- The LINE agent exposes exactly seven allowlisted tools, including the existing
  `search_products`.
- Product details and stock remain grounded in Supabase.
- Natural-language add/remove mutations are atomic and replay-safe.
- Cart totals come from current database prices, never model arithmetic.
- Missing address produces a request for complete address data and no order.
- Address edit affects only the current LINE account.
- A single recently shown product resolves “เอาสองลัง”; an ambiguous recent
  carousel asks the user to identify the product and performs no mutation.
- Cart intents return text/cart summaries even if product search was used to
  resolve a SKU; they never fall back to a product carousel.
- Checkout needs explicit user confirmation and creates at most one COD order
  per webhook event.
- Existing LINE signature, direct card add-to-cart, Flex, LIFF, and staff API
  tests continue to pass.

## Open Questions

None for this increment. The user approved implementation after reviewing the
COD, address-PII, minimal-context, and tool-boundary behavior.
