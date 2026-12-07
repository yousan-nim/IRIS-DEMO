import assert from "node:assert/strict";
import test from "node:test";
import { AuthError, parseBearerToken } from "./auth.ts";

test("parseBearerToken returns a trimmed bearer token", () => {
  assert.equal(parseBearerToken("Bearer valid-access-token"), "valid-access-token");
});

test("parseBearerToken rejects missing and malformed authorization headers", () => {
  for (const header of [null, "", "Basic abc", "Bearer", "Bearer one two"]) {
    assert.throws(() => parseBearerToken(header), AuthError);
  }
});
