import assert from "node:assert/strict";
import test from "node:test";
import {
  LineRuntimeConfigurationError,
  readLineRuntimeConfig,
} from "./runtime-config.ts";

test("LINE runtime configuration reads server-only credentials", () => {
  assert.deepEqual(
    readLineRuntimeConfig({
      LINE_CHANNEL_SECRET: " channel-secret ",
      LINE_CHANNEL_ACCESS_TOKEN: " channel-access-token ",
      NEXT_PUBLIC_SUPABASE_URL: " https://project.supabase.co ",
      SUPABASE_SECRET_KEY: " supabase-secret-key ",
      LINE_SESSION_SECRET: " session-secret-that-is-at-least-32-characters ",
      APP_BASE_URL: " https://iris.yousan-nim.com/path-ignored ",
    }),
    {
      channelSecret: "channel-secret",
      channelAccessToken: "channel-access-token",
      supabaseUrl: "https://project.supabase.co",
      supabaseSecretKey: "supabase-secret-key",
      quotationSecret: "session-secret-that-is-at-least-32-characters",
      appBaseUrl: "https://iris.yousan-nim.com",
    },
  );
});

test("LINE runtime configuration rejects missing values without exposing secrets", () => {
  for (const environment of [
    {},
    { LINE_CHANNEL_SECRET: "secret" },
    {
      LINE_CHANNEL_SECRET: "secret",
      LINE_CHANNEL_ACCESS_TOKEN: "token",
      NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_SECRET_KEY: "supabase-secret-key",
    },
  ]) {
    assert.throws(
      () => readLineRuntimeConfig(environment),
      (error: unknown) => {
        assert.ok(error instanceof LineRuntimeConfigurationError);
        assert.equal(error.message, "LINE webhook is not configured.");
        assert.doesNotMatch(error.message, /secret|token/i);
        return true;
      },
    );
  }
});

test("LINE runtime configuration falls back to the Vercel production URL", () => {
  const config = readLineRuntimeConfig({
    LINE_CHANNEL_SECRET: "channel-secret",
    LINE_CHANNEL_ACCESS_TOKEN: "channel-access-token",
    NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_SECRET_KEY: "supabase-secret-key",
    LINE_SESSION_SECRET: "session-secret-that-is-at-least-32-characters",
    VERCEL_PROJECT_PRODUCTION_URL: "iris-demo.vercel.app",
  });

  assert.equal(config.appBaseUrl, "https://iris-demo.vercel.app");
});
