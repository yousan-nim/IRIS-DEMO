import assert from "node:assert/strict";
import test from "node:test";
import { createRateLimiter } from "./rate-limit.ts";

test("rate limiter permits ten requests per user in a sliding minute", () => {
  const limiter = createRateLimiter({ limit: 10, windowMs: 60_000 });

  for (let index = 0; index < 10; index += 1) {
    assert.equal(limiter.consume("staff-1", index), true);
  }
  assert.equal(limiter.consume("staff-1", 10), false);
  assert.equal(limiter.consume("staff-2", 10), true);
  assert.equal(limiter.consume("staff-1", 60_000), true);
});

test("rate limiter rejects invalid configuration", () => {
  assert.throws(() => createRateLimiter({ limit: 0, windowMs: 60_000 }));
  assert.throws(() => createRateLimiter({ limit: 10, windowMs: 0 }));
});
