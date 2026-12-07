# Spec: LINE Product Q&A

## Objective

Allow a customer to send a one-turn Thai product question to the IRIS LINE
Official Account and receive a grounded answer from the existing product Q&A
service.

The first increment supports text messages from one-to-one user chats only. It
does not create orders, link a LINE identity to a Supabase user, or retain a
multi-turn conversation.

## Assumptions

- The LINE bot is customer-facing, not restricted to `staff_members`.
- The deployment supports Next.js `after()`/`waitUntil` semantics. Vercel does;
  a self-hosted deployment must supply `waitUntil` as documented by Next.js.
- LINE webhook redelivery will be enabled in LINE Developers Console.
- The existing server-only `SUPABASE_SECRET_KEY` is allowed in the background
  worker. It is never sent to LINE, OpenAI, or a browser.
- Product answers reuse `answerProductQuestion()` and the existing
  `search_products` RPC, which returns active products only.

## Tech Stack

- Next.js 16.5.1 Route Handler and stable `after()` API.
- Supabase JavaScript 2.120 and PostgreSQL migrations.
- OpenAI JavaScript SDK 7.71 and the existing Responses API tool loop.
- Official LINE Node.js Messaging API SDK.

## Commands

```bash
npm run test:unit
npm run typecheck
npm run lint
npm run build
npm run dev
```

## HTTP Contract

`POST /api/v1/line/webhook`

1. Read the exact raw request body.
2. Verify `x-line-signature` before parsing JSON.
3. Accept an empty `events` array for LINE webhook verification.
4. Accept only one-to-one text message events with a LINE user ID, reply token,
   webhook event ID, message ID, timestamp, and a trimmed question of 1–1,000
   characters.
5. Atomically claim each event by `webhookEventId`; do not process a completed
   or currently processing event twice.
6. Schedule claimed work with `after()` and return HTTP 200 immediately.

Responses never contain credentials or provider errors:

- `200 { "ok": true }` for valid signed webhooks, including ignored events.
- `400 { "error": { "code": "INVALID_WEBHOOK", ... } }` for malformed JSON
  or webhook shapes.
- `401 { "error": { "code": "INVALID_SIGNATURE", ... } }` for missing or
  invalid signatures.
- `500 { "error": { "code": "INTERNAL_ERROR", ... } }` for configuration or
  persistence failures.

## Background Processing

For each claimed text event:

1. Enforce a best-effort per-instance limit of 10 questions per LINE user per
   minute.
2. Use a server-only Supabase client to call `search_products` through the
   existing validated adapter.
3. Call `answerProductQuestion()`; never call the staff-only HTTP route.
4. Cap the outgoing LINE text to 5,000 UTF-16 code units.
5. Reply once with the event reply token.
6. Mark the event completed with answer/model metadata, or failed with a
   generic machine-readable error code.

## Database

### `line_accounts`

- Internal UUID primary key.
- Unique LINE user ID.
- Optional future `auth.users` link.
- First-seen and last-seen timestamps.

### `line_product_question_events`

- LINE `webhook_event_id` primary key for idempotency.
- Destination bot ID, LINE message ID, LINE account reference.
- Input text, event timestamp, and redelivery flag.
- Processing status and attempts.
- Answer, OpenAI response ID, model, and tool-call count on success.
- Generic error code on failure.
- `expires_at` set to 30 days for a future retention cleanup job.

No LINE channel secret, channel access token, webhook signature, raw webhook,
or reply token is stored in PostgreSQL.

## Project Structure

- `src/app/api/v1/line/webhook/route.ts` — raw HTTP boundary and `after()`.
- `src/lib/line/contracts.ts` — strict webhook parsing.
- `src/lib/line/webhook-handler.ts` — signature, claim, and scheduling flow.
- `src/lib/line/process-product-question.ts` — Q&A and LINE reply worker.
- `src/lib/line/repository.ts` — server-only Supabase persistence/RPC adapter.
- `src/lib/line/client.ts` — official LINE SDK boundary.
- `supabase/migrations/*_line_product_qa.sql` — tables and atomic claim RPC.

## Configuration

Only placeholders are committed in `.env.example`:

```dotenv
LINE_CHANNEL_SECRET=<line-channel-secret>
LINE_CHANNEL_ACCESS_TOKEN=<line-channel-access-token>
```

Both values are server-only and must never use the `NEXT_PUBLIC_` prefix.

## Testing Strategy

- Unit-test signature failure, malformed bodies, empty verification events,
  ignored non-text/group events, valid text scheduling, and duplicate claims.
- Unit-test worker success, rate limiting, answer truncation, and generic
  failure persistence with injected fakes.
- SQL-test initial claim, duplicate suppression, failed-event retry, and
  completed-event suppression.
- Run a real LINE webhook test only after the user supplies credentials and a
  public HTTPS URL.

## Security Boundaries

- Always verify the exact raw body with the channel secret before JSON parsing.
- Treat LINE payloads, product text, and LLM output as untrusted data.
- Keep LINE and Supabase credentials server-only and out of logs/database.
- Enforce input size, output size, tool-loop, product-result, and rate limits.
- Grant LINE tables and claim RPC to `service_role` only.
- Never use model-generated SQL or let LINE users invoke product mutations.

## Success Criteria

- A signed one-to-one text event returns HTTP 200 before LLM processing.
- Exactly one background job is scheduled for a new webhook event ID.
- Redelivery cannot produce two replies for processing/completed events.
- The worker returns the grounded product answer through LINE reply messaging.
- Invalid signatures do not parse, persist, schedule, or call the LLM.
- Unit tests, SQL tests, lint, typecheck, and production build pass.
- No real secret or reply token is committed, logged, or retained.

## Deferred

- LINE Login/LIFF account linking.
- Multi-turn conversation history.
- Group and room chats.
- Images, audio, files, postbacks, and rich/flex messages.
- Order creation and customer-address capture.
- Distributed rate limiting and scheduled 30-day retention cleanup.
