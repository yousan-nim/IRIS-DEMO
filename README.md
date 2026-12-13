# IRIS

**An AI-powered LINE commerce assistant for Thai SMEs.**

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3FCF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![OpenAI](https://img.shields.io/badge/OpenAI-Responses_API-412991?logo=openai&logoColor=white)](https://platform.openai.com/)
[![LINE](https://img.shields.io/badge/LINE-Messaging_API-00C300?logo=line&logoColor=white)](https://developers.line.biz/)

IRIS turns natural Thai conversations into grounded product answers, cart
updates, shipping-address capture, cash-on-delivery orders, and secure PDF
quotations. It is designed around a simple principle: **the model understands
language, while deterministic application code owns identity, prices, stock,
totals, and transactions.**

> This repository is a portfolio demonstration. It implements a complete COD
> ordering flow, but it does not collect card or bank payments.

**Live deployment:** [iris.yousan-nim.com](https://iris.yousan-nim.com/)

## The problem

Many small businesses in Thailand receive orders through LINE. Staff repeatedly
answer the same product questions, check stock in another system, copy customer
addresses, calculate totals, and prepare quotations by hand. The process is
slow, difficult to audit, and vulnerable to incorrect prices, quantities, or
inventory information.

IRIS demonstrates how AI can remove the conversational workload without giving
an LLM uncontrolled access to business transactions.

## End-to-end customer flow

1. A customer asks a product question in conversational Thai.
2. IRIS searches the product database before answering price, stock, ingredient,
   allergen, package-size, or storage questions.
3. The customer adds or removes cartons using natural language or a LINE Flex
   Message action.
4. The customer reviews and edits the same cart through the LIFF storefront.
5. IRIS captures and synchronizes the customer's shipping address.
6. One explicit confirmation creates an idempotent cash-on-delivery order.
7. LINE returns the order number, total, and a one-hour signed link to a Thai PDF
   quotation.

Example conversation:

```text
Customer: เอากาแฟสกัดเย็น 3 ลัง
IRIS: เพิ่มกาแฟสกัดเย็น 3 ลังเรียบร้อยครับ ยอดรวม 2,160 บาท

Customer: ในตะกร้ามีอะไรบ้าง
IRIS: กาแฟสกัดเย็น 3 ลัง ราคา 720 บาท/ลัง รวม 2,160 บาท

Customer: ยืนยันคำสั่งซื้อ
IRIS: สร้างออเดอร์เรียบร้อย พร้อมลิงก์ดาวน์โหลดใบเสนอราคา PDF
```

## Product highlights

| Area | What IRIS does |
| --- | --- |
| Product Q&A | Answers from current Supabase product data instead of model memory |
| Natural Thai | Understands conversational requests such as `เอาสองลัง` using bounded recent context |
| LINE Flex Messages | Renders product cards with images, live prices, stock, and add-to-cart actions |
| Commerce tools | Searches products, reads and changes carts, manages addresses, and checks out |
| LIFF storefront | Provides responsive product, category, cart, and checkout pages inside LINE |
| Order workflow | Rechecks price and stock transactionally, deducts inventory, and prevents duplicate orders |
| PDF quotation | Generates a Thai-capable quotation from immutable order snapshots |
| Staff API | Exposes an authenticated product-question endpoint protected by Supabase staff membership |

## Where AI is—and is not—used

The OpenAI Responses API interprets Thai language, resolves intent, and selects
from seven allowlisted tools:

| Tool | Responsibility |
| --- | --- |
| `search_products` | Search products and retrieve details, price, and stock |
| `get_cart` | Read the verified LINE customer's current cart and server totals |
| `add_to_cart` | Add an exact SKU and carton quantity atomically |
| `remove_from_cart` | Reduce an exact SKU and carton quantity atomically |
| `get_shipping_address` | Read the current saved delivery address |
| `save_shipping_address` | Validate and save a complete delivery address |
| `checkout_cart` | Create a COD order only after code-derived confirmation |

The model never receives permission to choose a user identity, calculate an
authoritative total, execute SQL, invent stock, or place an order without an
explicit confirmation recognized by application code.

## Architecture

```mermaid
flowchart LR
    Customer[LINE customer] --> LINE[LINE OA and LIFF]
    LINE -->|Signed webhook| API[Next.js Route Handlers]
    LINE -->|LINE ID token| Session[Signed HttpOnly session]
    Session --> API
    API --> Agent[OpenAI Responses API]
    Agent -->|Strict function calls| Tools[Allowlisted commerce tools]
    Tools --> RPC[Supabase RPC layer]
    API --> RPC
    RPC --> DB[(PostgreSQL)]
    DB -->|Products, carts, addresses, orders| RPC
    API --> Flex[Text and Flex replies]
    API --> PDF[Signed quotation PDF]
    Flex --> LINE
    PDF --> LINE
```

### Key engineering decisions

- **Database-grounded answers:** product facts must come from
  `search_products`; missing data is reported instead of guessed.
- **Verified identity:** LINE user IDs come only from a signature-verified
  webhook or a server-verified LINE ID token.
- **Deterministic side effects:** PostgreSQL RPCs own stock checks, cart changes,
  totals, address ownership, and order creation.
- **Replay safety:** webhook event IDs and request UUIDs make cart mutations and
  checkout idempotent.
- **Bounded agent state:** only recent product SKUs, the last intent, and a
  pending action are retained for 30 minutes—not the full conversation.
- **Human authorization boundary:** saving an address never places an order;
  checkout requires explicit confirmation in the current conversation state.

## Security and reliability

- Verifies the LINE signature against the exact raw webhook body before parsing.
- Keeps Supabase service credentials, OpenAI keys, and LINE credentials on the
  server only.
- Uses strict schemas for HTTP input, model tool arguments, RPC results, and
  user-facing output.
- Enables RLS and restricts LINE commerce data to service-role RPCs.
- Derives cart ownership from verified sessions instead of client-supplied IDs.
- Rechecks product availability, price, and stock inside the checkout transaction.
- Uses owner-scoped, expiring HMAC links for PDF quotations.
- Applies rate limits and bounded model rounds, tool calls, text, and quantities.
- Returns generic provider errors without exposing SQL, credentials, tokens, or
  another customer's data.

## Tech stack

- **Frontend:** Next.js App Router, React, TypeScript, Tailwind CSS
- **AI:** OpenAI Responses API with strict function calling
- **Messaging:** LINE Messaging API, Flex Messages, LINE Login, and LIFF
- **Data:** Supabase, PostgreSQL, RLS, transactional RPCs, and Storage
- **Documents:** `pdf-lib`, Fontkit, and embedded Noto Sans Thai fonts
- **Deployment:** Vercel
- **Testing:** Node.js test runner and PostgreSQL behavior/security assertions

## Project structure

```text
src/app/api/llm/             LLM factory, tool loop, and strict tool registry
src/app/api/v1/              LINE, product, cart, address, order, and PDF APIs
src/app/liff/                Product catalog, cart, and checkout user interfaces
src/lib/line/                Webhook verification, LINE replies, cart, and context
src/lib/liff/                LINE authentication, sessions, API adapters, and contracts
src/lib/quotation/           Signed download tokens and Thai PDF generation
supabase/migrations/         Additive database schema and transactional RPCs
supabase/rollback/           Matching rollback scripts
supabase/tests/              SQL behavior, authorization, and replay-safety tests
docs/specs/                  Feature contracts, boundaries, and design rationale
assets/product-images/       Seed catalog artwork uploaded to Supabase Storage
```

## Local development

### Prerequisites

- Node.js 20 or later
- A Supabase project with direct PostgreSQL access
- An OpenAI API project
- LINE Messaging API and LINE Login/LIFF channels under the same provider
- `psql` for applying and testing the SQL migrations

### 1. Install dependencies

```bash
npm install
```

### 2. Configure the environment

```bash
cp .env.example .env.local
```

| Variable | Visibility | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Browser-safe Supabase key |
| `SUPABASE_SECRET_KEY` | Server only | Service operations and protected RPCs |
| `DATABASE_URL` | Server/tooling only | Direct PostgreSQL migrations and SQL tests |
| `OPENAI_API_KEY` | Server only | OpenAI Responses API authentication |
| `OPENAI_MODEL` | Server only | Configurable model ID |
| `LINE_CHANNEL_SECRET` | Server only | Webhook signature verification |
| `LINE_CHANNEL_ACCESS_TOKEN` | Server only | LINE reply messaging |
| `NEXT_PUBLIC_LINE_LIFF_ID` | Public | LIFF application ID |
| `LINE_LOGIN_CHANNEL_ID` | Server only | LINE ID-token audience verification |
| `LINE_SESSION_SECRET` | Server only | Application sessions and quotation signatures |
| `APP_BASE_URL` | Server only | Canonical origin for quotation download links |

Never commit `.env`, `.env.local`, access tokens, or secret keys. Only
placeholders belong in `.env.example`.

### 3. Apply migrations and seed products

For a fresh database, run the timestamped migrations in order:

```bash
for migration in supabase/migrations/*.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$migration"
done

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
```

Upload the five seed product images to the configured Supabase Storage bucket:

```bash
npm run sync:product-images
```

### 4. Configure LINE

- Messaging API webhook URL:
  `https://<your-domain>/api/v1/line/webhook`
- LIFF endpoint URL: `https://<your-domain>/liff`
- Enable the LIFF `openid` scope.
- Keep the Messaging API and LINE Login/LIFF channels under the same LINE
  provider so their user IDs match.

### 5. Start the application

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). LIFF pages require a valid
LINE configuration and are best tested from the LINE client.

## Available commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the local Next.js development server |
| `npm run build` | Build the application and verify packaged Thai PDF fonts |
| `npm run start` | Start the production build |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run TypeScript without emitting files |
| `npm run test:unit` | Run application unit and contract tests |
| `npm run test:product-api` | Run five live, database-grounded product questions |
| `npm run sync:product-images` | Upload seed product images to Supabase Storage |

Run the SQL behavior and security tests against a configured database:

```bash
for test_file in supabase/tests/*.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$test_file"
done
```

## Main HTTP interfaces

| Method and path | Purpose |
| --- | --- |
| `POST /api/v1/line/webhook` | Receive signature-verified LINE events |
| `POST /api/v1/auth/line` | Exchange a LINE ID token for a signed application session |
| `GET /api/v1/products` | Load the authenticated LIFF product catalog |
| `GET /api/v1/cart` | Load the authenticated LINE cart |
| `PATCH /api/v1/cart/items/:sku` | Set an item's absolute carton quantity |
| `DELETE /api/v1/cart/items/:sku` | Remove an item from the cart |
| `GET /api/v1/shipping-address` | Load the current LINE shipping address |
| `POST /api/v1/orders` | Create an idempotent COD order from the live cart |
| `GET /api/v1/quotations/:orderId` | Download an owner-scoped quotation PDF |
| `POST /api/v1/product-questions` | Ask a product question as authenticated staff |

## Testing strategy

The current revision passes **144 automated unit and contract tests**. The
project combines these fast checks with database-level assertions:

- Parsers reject unknown fields, malformed payloads, and oversized values.
- Tool tests prove identity is injected by the server rather than the model.
- LINE tests cover invalid signatures, duplicate webhooks, reply behavior, and
  natural-language checkout confirmation.
- LIFF tests cover ID-token verification, session ownership, same-origin
  mutations, cart conflicts, and checkout replay.
- Quotation tests cover token tampering, expiry, ownership, Thai text, and font
  packaging in the production build.
- SQL tests cover RLS, ownership isolation, atomic cart changes, stock locking,
  immutable order snapshots, and duplicate-order prevention.

## Current scope and next steps

Implemented in this demo:

- Product discovery and product Q&A
- Natural-language LINE commerce
- Product Flex Messages
- LIFF catalog, cart, address sync, and COD checkout
- Transactional inventory deduction and order snapshots
- Secure Thai PDF quotations

Deliberately out of scope:

- Online payment gateway and payment webhooks
- Shipping-provider integration and fee calculation
- Coupons, tax invoices, refunds, and cancellations
- Order-history and fulfillment-tracking interfaces
- Human-agent handoff dashboard and production analytics

A practical SME pilot would measure median handling time per order, manual
touches, order-error rate, self-service completion, escalation rate, and total
platform cost per completed order.

## What this project demonstrates

- Designing an AI feature around a real business workflow rather than an open
  ended chatbot
- Combining LLM flexibility with deterministic transactional boundaries
- Building secure LINE and LIFF identity flows without trusting client IDs
- Modeling carts, addresses, inventory, orders, and immutable quotation data
- Shipping a tested full-stack system across AI, API, database, UI, and PDF
  generation layers
