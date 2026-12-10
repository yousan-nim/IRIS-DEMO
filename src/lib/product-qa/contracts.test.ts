import assert from "node:assert/strict";
import test from "node:test";
import {
  ContractError,
  parseProductQuestionRequest,
} from "./contracts.ts";

test("parseProductQuestionRequest trims a valid question", () => {
  assert.deepEqual(parseProductQuestionRequest({ question: "  ชาเขียวมีราคาเท่าไร  " }), {
    question: "ชาเขียวมีราคาเท่าไร",
  });
});

test("parseProductQuestionRequest rejects empty, oversized, and unknown fields", () => {
  for (const input of [
    { question: "   " },
    { question: "ก".repeat(1001) },
    { question: "ชาเขียว", history: [] },
    null,
  ]) {
    assert.throws(() => parseProductQuestionRequest(input), ContractError);
  }
});
