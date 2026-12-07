import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { formatLiveTestResult } from "../src/lib/product-qa/live-test-output.ts";

const requiredEnvironment = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "OPENAI_API_KEY",
  "OPENAI_MODEL",
];

for (const name of requiredEnvironment) {
  if (!process.env[name]?.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const apiBaseUrl = process.env.PRODUCT_API_BASE_URL ?? "http://127.0.0.1:3000";
const authOptions = {
  autoRefreshToken: false,
  persistSession: false,
  detectSessionInUrl: false,
};

const admin = createClient(supabaseUrl, secretKey, { auth: authOptions });
const staffClient = createClient(supabaseUrl, publishableKey, {
  auth: authOptions,
});

const testCases = [
  {
    question: "มีชาเขียวราคาไม่เกิน 500 บาทไหม",
    sku: "IRIS-TEA-001",
    verify(product) {
      assert.equal(product.pricePerCarton, 420);
    },
  },
  {
    question: "กาแฟสกัดเย็นมีส่วนผสมอะไร และหนึ่งลังมีกี่ขวด",
    sku: "IRIS-COFFEE-001",
    verify(product) {
      assert.match(product.ingredients, /อาราบิก้า/);
      assert.equal(product.unitsPerCarton, 12);
    },
  },
  {
    question: "น้ำส้มราคาเท่าไรและตอนนี้มีของไหม",
    sku: "IRIS-JUICE-001",
    verify(product) {
      assert.equal(product.pricePerCarton, 960);
      assert.equal(product.stockCartons, 0);
    },
  },
  {
    question: "สินค้าที่ราคาถูกที่สุดและยังมีสต็อกคืออะไร",
    sku: "IRIS-WATER-001",
    verify(product) {
      assert.equal(product.pricePerCarton, 180);
      assert.ok(product.stockCartons > 0);
    },
  },
  {
    question: "ชาเขียวมีข้อมูลสารก่อภูมิแพ้และวิธีเก็บอย่างไร",
    sku: "IRIS-TEA-001",
    verify(product) {
      assert.ok(product.allergenInformation?.length > 0);
      assert.ok(product.storageInstructions?.length > 0);
    },
  },
];

function serviceError(action, error) {
  const code = typeof error?.code === "string" ? error.code : "unknown";
  return new Error(`${action} failed (${code}).`);
}

async function askQuestion(accessToken, testCase, index) {
  const response = await fetch(`${apiBaseUrl}/api/v1/product-questions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ question: testCase.question }),
    signal: AbortSignal.timeout(90_000),
  });

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const code = body?.error?.code ?? "INVALID_RESPONSE";
    throw new Error(`Question ${index + 1} returned HTTP ${response.status} (${code}).`);
  }

  assert.equal(typeof body?.data?.answer, "string");
  assert.ok(body.data.answer.length > 0);
  assert.equal(typeof body.data.responseId, "string");
  assert.ok(Array.isArray(body.data.products));
  assert.equal(typeof body?.meta?.model, "string");
  assert.ok(Number.isInteger(body?.meta?.toolCalls));
  assert.ok(body.meta.toolCalls > 0);

  const product = body.data.products.find((item) => item.sku === testCase.sku);
  assert.ok(product, `Question ${index + 1} did not return ${testCase.sku}.`);
  testCase.verify(product);
  console.log(
    `\n${formatLiveTestResult({
      current: index + 1,
      total: testCases.length,
      question: testCase.question,
      answer: body.data.answer,
      product,
      model: body.meta.model,
      toolCalls: body.meta.toolCalls,
    })}`,
  );
}

let temporaryUserId;

try {
  const email = `iris-product-api-${randomUUID()}@example.com`;
  const password = `Iris-${randomUUID()}-Aa1!`;
  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
  if (createError || !created.user) {
    throw serviceError("Temporary user creation", createError);
  }
  temporaryUserId = created.user.id;

  const { error: staffError } = await admin
    .from("staff_members")
    .insert({ user_id: temporaryUserId, role: "sales" });
  if (staffError) {
    throw serviceError("Temporary staff creation", staffError);
  }

  const { data: signedIn, error: signInError } =
    await staffClient.auth.signInWithPassword({ email, password });
  if (signInError || !signedIn.session?.access_token) {
    throw serviceError("Temporary staff sign-in", signInError);
  }

  for (const [index, testCase] of testCases.entries()) {
    await askQuestion(signedIn.session.access_token, testCase, index);
  }

  console.log("All five live product questions passed.");
} finally {
  if (temporaryUserId) {
    const { error: deleteError } =
      await admin.auth.admin.deleteUser(temporaryUserId);
    if (deleteError) {
      throw serviceError("Temporary user cleanup", deleteError);
    }
  }
}
