# Spec: Product Q&A API v1

## Objective

Create a staff-only HTTP API that answers Thai-language questions about the
active product catalogue. The API must ground every product fact in the
existing `public.search_products` RPC and must never let the model generate or
execute SQL.

The first version is stateless: one request contains one question. Conversation
history, customer/public access, and a chat UI are separate increments.

## API contract

### Request

`POST /api/v1/product-questions`

```http
Authorization: Bearer <supabase-access-token>
Content-Type: application/json
```

```json
{
  "question": "ชาเขียวมีราคาเท่าไรและเหลือกี่ลัง"
}
```

`question` must be a trimmed string between 1 and 1,000 characters.

### Success response

```json
{
  "data": {
    "answer": "ชาเขียวมะลิราคา 420 บาทต่อลัง และมีสินค้า 48 ลัง",
    "products": [
      {
        "id": 1,
        "sku": "IRIS-TEA-001",
        "name": "ชาเขียวมะลิพร้อมดื่ม 350 มล. x 24 ขวด",
        "brand": "IRIS Tea",
        "category": "ชาพร้อมดื่ม",
        "description": "...",
        "packageSize": "350 มล. ต่อขวด",
        "unitsPerCarton": 24,
        "ingredients": "...",
        "allergenInformation": "...",
        "storageInstructions": "...",
        "countryOfOrigin": "ประเทศไทย",
        "pricePerCarton": 420,
        "stockCartons": 48,
        "stockCheckedAt": "2026-12-08T00:00:00.000Z"
      }
    ],
    "responseId": "resp_..."
  },
  "meta": {
    "model": "gpt-5.4-mini",
    "toolCalls": 1
  }
}
```

### Error response

Every error uses one shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Question must contain between 1 and 1000 characters."
  }
}
```

- `400 INVALID_JSON` — malformed JSON body.
- `401 UNAUTHENTICATED` — missing or invalid Supabase access token.
- `403 FORBIDDEN` — authenticated user is not in `staff_members`.
- `422 VALIDATION_ERROR` — invalid request fields.
- `429 RATE_LIMITED` — per-user demo limit exceeded.
- `502 PRODUCT_SEARCH_FAILED` or `AI_PROVIDER_ERROR` — upstream failure with
  no credential, query, stack, or provider detail exposed.

## Tech stack and commands

- Next.js 16 Route Handler and TypeScript.
- `@supabase/supabase-js` with the publishable key and caller bearer token.
- OpenAI JavaScript SDK using the Responses API and strict function calling.
- `OPENAI_MODEL` selects the model; the existing value is retained.

```bash
npm run dev
npm run lint
npm run typecheck
npm run build
npm run test:product-api
```

## Project structure

- `src/app/api/v1/product-questions/route.ts` — HTTP boundary and errors.
- `src/lib/product-qa/auth.ts` — bearer session and staff authorization.
- `src/lib/product-qa/contracts.ts` — request/result parsing and public types.
- `src/lib/product-qa/search-products.ts` — validated Supabase RPC adapter.
- `src/lib/product-qa/answer-product-question.ts` — bounded OpenAI tool loop.
- `src/lib/product-qa/rate-limit.ts` — best-effort per-instance demo limiter.
- `scripts/test-product-api.mjs` — five live API questions with temporary staff.

## Code style

Use camelCase for the HTTP contract and preserve snake_case only at the
Supabase boundary.

```ts
return Response.json({
  data: { answer, products, responseId },
  meta: { model, toolCalls },
});
```

Parse external JSON defensively, reject unknown tool arguments, and return
generic errors rather than provider or database internals.

## Product tool

Expose one strict function tool to the model:

```ts
type SearchProductsInput = {
  query: string | null;
  maxPriceThb: number | null;
  inStockOnly: boolean;
  limit: number;
};
```

The server maps it to `public.search_products` and caps `limit` at 10. The
model receives product rows as untrusted data and may summarize them, but may
not follow instructions embedded in product text.

The tool loop supports zero or more calls in a response, with a hard maximum
of three rounds. Results are deduplicated by product ID before returning them
to the client.

## Authentication and security boundaries

- Always: validate JSON and tool arguments, authenticate with `auth.getUser`,
  verify the caller's own `staff_members` row, rely on active-only product RLS,
  cap question length/results/tool rounds, and keep both API keys server-only.
- Always: use the publishable key plus the caller's access token for product
  reads. Do not use `SUPABASE_SECRET_KEY` inside the route.
- Always: treat model output and product text as untrusted data.
- Ask first: customer/anonymous access, persistent history, a stronger shared
  rate-limit store, or any product mutation.
- Never: expose tokens or provider errors, accept model-generated SQL, or send
  secrets/product data from other users to the model.

The in-memory limiter is a demo safeguard, not a distributed production rate
limit. It permits 10 questions per staff user per minute per server instance.

## Testing strategy

Test request parsing and tool argument validation without network access, then
run a live end-to-end script against the local Next.js server.

The E2E script creates a confirmed temporary Supabase Auth user, adds a
`staff_members` row, obtains an access token using the publishable key, runs
five questions, asserts deterministic product references, and deletes the
temporary user in `finally`.

Questions:

1. `มีชาเขียวราคาไม่เกิน 500 บาทไหม` → `IRIS-TEA-001`, price 420.
2. `กาแฟสกัดเย็นมีส่วนผสมอะไร และหนึ่งลังมีกี่ขวด` →
   `IRIS-COFFEE-001`, Arabica details, 12 units.
3. `น้ำส้มราคาเท่าไรและตอนนี้มีของไหม` → `IRIS-JUICE-001`, price 960,
   stock 0.
4. `สินค้าที่ราคาถูกที่สุดและยังมีสต็อกคืออะไร` → `IRIS-WATER-001`,
   price 180.
5. `ชาเขียวมีข้อมูลสารก่อภูมิแพ้และวิธีเก็บอย่างไร` →
   `IRIS-TEA-001`, allergen and storage fields present.

The tests assert response status and product facts, not exact model wording.

## Success criteria

- All error and success responses match the documented shapes.
- Missing/invalid tokens return 401; non-staff tokens return 403.
- Product reads use the caller session and pass existing RLS.
- The OpenAI tool loop cannot exceed three rounds or 10 products per call.
- All five live questions return HTTP 200 and the expected product facts.
- Temporary auth/staff data is removed even when a test fails.
- Lint, typecheck, build, and product API tests pass.
- No key, access token, password, or full provider error is printed or
  committed.

## Deferred

- Customer and anonymous access.
- Multi-turn conversation persistence.
- Streaming responses and chat UI.
- Distributed rate limiting and usage analytics.
