import assert from "node:assert/strict";
import test from "node:test";
import { formatLiveTestResult } from "./live-test-output.ts";

test("formatLiveTestResult shows the question, LLM answer, matched product, and model usage", () => {
  const output = formatLiveTestResult({
    current: 1,
    total: 5,
    question: "ชาเขียวราคาเท่าไร",
    answer: "ชาเขียวมะลิราคา 420 บาทต่อลัง",
    product: {
      sku: "IRIS-TEA-001",
      name: "ชาเขียวมะลิพร้อมดื่ม",
      pricePerCarton: 420,
      stockCartons: 48,
    },
    model: "gpt-test",
    toolCalls: 1,
  });

  assert.equal(
    output,
    [
      "[1/5] PASS IRIS-TEA-001",
      "คำถาม: ชาเขียวราคาเท่าไร",
      "คำตอบ LLM: ชาเขียวมะลิราคา 420 บาทต่อลัง",
      "สินค้าที่ตรวจ: ชาเขียวมะลิพร้อมดื่ม (IRIS-TEA-001)",
      "ราคา/สต็อก: 420 บาทต่อลัง | 48 ลัง",
      "Model: gpt-test | Tool calls: 1",
    ].join("\n"),
  );
});

test("formatLiveTestResult removes terminal control characters from untrusted text", () => {
  const output = formatLiveTestResult({
    current: 1,
    total: 1,
    question: "\u001b[31mชาเขียวราคาเท่าไร",
    answer: "420 บาท\nมีสินค้า",
    product: {
      sku: "IRIS-TEA-001",
      name: "ชาเขียว\u0007มะลิ",
      pricePerCarton: 420,
      stockCartons: 48,
    },
    model: "gpt-test",
    toolCalls: 1,
  });

  assert.doesNotMatch(output, /\u001b|\u0007/);
  assert.match(output, /คำตอบ LLM: 420 บาท\nมีสินค้า/);
});
