import assert from "node:assert/strict";
import test from "node:test";
import {
  LiffRuntimeConfigurationError,
  readLiffRuntimeConfig,
} from "./runtime-config.ts";

test("LIFF runtime configuration reads and trims server values", () => {
  assert.deepEqual(
    readLiffRuntimeConfig({
      LINE_LOGIN_CHANNEL_ID: " 2000000000 ",
      LINE_SESSION_SECRET: " session-secret-that-is-at-least-32-characters ",
      NEXT_PUBLIC_SUPABASE_URL: " https://project.supabase.co ",
      SUPABASE_SECRET_KEY: " supabase-secret-key ",
    }),
    {
      lineLoginChannelId: "2000000000",
      sessionSecret: "session-secret-that-is-at-least-32-characters",
      supabaseUrl: "https://project.supabase.co",
      supabaseSecretKey: "supabase-secret-key",
    },
  );
});

test("LIFF runtime configuration rejects missing or unsafe values generically", () => {
  for (const environment of [
    {},
    {
      LINE_LOGIN_CHANNEL_ID: "not-numeric",
      LINE_SESSION_SECRET: "session-secret-that-is-at-least-32-characters",
      NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_SECRET_KEY: "secret",
    },
    {
      LINE_LOGIN_CHANNEL_ID: "2000000000",
      LINE_SESSION_SECRET: "short",
      NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_SECRET_KEY: "secret",
    },
  ]) {
    assert.throws(
      () => readLiffRuntimeConfig(environment),
      (error: unknown) => {
        assert.ok(error instanceof LiffRuntimeConfigurationError);
        assert.equal(error.message, "LIFF cart is not configured.");
        return true;
      },
    );
  }
});
