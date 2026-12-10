import assert from "node:assert/strict";
import test from "node:test";
import { liffDestination } from "./navigation.ts";

test("LIFF entry allows only catalog, cart, and checkout destinations", () => {
  assert.equal(liffDestination(null), "/liff/cart");
  assert.equal(liffDestination("/cart"), "/liff/cart");
  assert.equal(liffDestination("/checkout"), "/liff/checkout");
  assert.equal(liffDestination("/products"), "/liff/products");

  for (const untrusted of [
    "https://attacker.example",
    "//attacker.example",
    "/checkout/../../admin",
    "/checkout?next=https://attacker.example",
  ]) {
    assert.equal(liffDestination(untrusted), "/liff/cart");
  }
});
