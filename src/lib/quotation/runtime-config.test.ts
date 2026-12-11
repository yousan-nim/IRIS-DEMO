import assert from "node:assert/strict";
import test from "node:test";
import {
  QuotationRuntimeConfigurationError,
  readQuotationRuntimeConfig,
} from "./runtime-config.ts";

test("quotation runtime reads only server-side credentials", () => {
  assert.deepEqual(
    readQuotationRuntimeConfig({
      NEXT_PUBLIC_SUPABASE_URL: " https://project.supabase.co ",
      SUPABASE_SECRET_KEY: " supabase-secret-key ",
      LINE_SESSION_SECRET: " session-secret-that-is-at-least-32-characters ",
    }),
    {
      supabaseUrl: "https://project.supabase.co",
      supabaseSecretKey: "supabase-secret-key",
      tokenSecret: "session-secret-that-is-at-least-32-characters",
    },
  );
});

test("quotation runtime rejects missing or weak configuration generically", () => {
  for (const environment of [
    {},
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_SECRET_KEY: "secret",
      LINE_SESSION_SECRET: "short",
    },
  ]) {
    assert.throws(
      () => readQuotationRuntimeConfig(environment),
      (error: unknown) => {
        assert.ok(error instanceof QuotationRuntimeConfigurationError);
        assert.equal(error.message, "Quotation service is not configured.");
        return true;
      },
    );
  }
});
