import assert from "node:assert/strict";
import test from "node:test";
import {
  ContractError,
  parseProductQuestionRequest,
  parseSearchProductsInput,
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

test("parseSearchProductsInput accepts the strict tool shape", () => {
  assert.deepEqual(
    parseSearchProductsInput({
      query: "  กาแฟอาราบิก้า  ",
      maxPriceThb: 800,
      inStockOnly: true,
      limit: 5,
    }),
    {
      query: "กาแฟอาราบิก้า",
      maxPriceThb: 800,
      inStockOnly: true,
      limit: 5,
    },
  );

  assert.deepEqual(
    parseSearchProductsInput({
      query: null,
      maxPriceThb: null,
      inStockOnly: false,
      limit: 10,
    }),
    {
      query: null,
      maxPriceThb: null,
      inStockOnly: false,
      limit: 10,
    },
  );
});

test("parseSearchProductsInput rejects unsafe model arguments", () => {
  for (const input of [
    { query: "ชา", maxPriceThb: null, inStockOnly: false },
    { query: "ชา", maxPriceThb: -1, inStockOnly: false, limit: 5 },
    { query: "ชา", maxPriceThb: null, inStockOnly: "yes", limit: 5 },
    { query: "ชา", maxPriceThb: null, inStockOnly: false, limit: 11 },
    { query: "ชา", maxPriceThb: null, inStockOnly: false, limit: 5, sql: "select *" },
  ]) {
    assert.throws(() => parseSearchProductsInput(input), ContractError);
  }
});
