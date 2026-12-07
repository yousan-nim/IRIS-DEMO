export class ContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ContractError";
  }
}

export type ProductQuestionRequest = {
  question: string;
};

export type SearchProductsInput = {
  query: string | null;
  maxPriceThb: number | null;
  inStockOnly: boolean;
  limit: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, expected: string[]): boolean {
  const actual = Object.keys(value).sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

export function parseProductQuestionRequest(value: unknown): ProductQuestionRequest {
  if (!isRecord(value) || !hasExactKeys(value, ["question"])) {
    throw new ContractError("Request body must contain only question.");
  }

  if (typeof value.question !== "string") {
    throw new ContractError("Question must be a string.");
  }

  const question = value.question.trim();
  if (question.length < 1 || question.length > 1_000) {
    throw new ContractError("Question must contain between 1 and 1000 characters.");
  }

  return { question };
}

export function parseSearchProductsInput(value: unknown): SearchProductsInput {
  const keys = ["inStockOnly", "limit", "maxPriceThb", "query"];
  if (!isRecord(value) || !hasExactKeys(value, keys)) {
    throw new ContractError("Invalid search_products arguments.");
  }

  if (value.query !== null && typeof value.query !== "string") {
    throw new ContractError("query must be a string or null.");
  }
  const query = typeof value.query === "string" ? value.query.trim() || null : null;
  if (query !== null && query.length > 100) {
    throw new ContractError("query must contain at most 100 characters.");
  }

  if (
    value.maxPriceThb !== null &&
    (typeof value.maxPriceThb !== "number" || !Number.isFinite(value.maxPriceThb) || value.maxPriceThb < 0)
  ) {
    throw new ContractError("maxPriceThb must be a non-negative number or null.");
  }

  if (typeof value.inStockOnly !== "boolean") {
    throw new ContractError("inStockOnly must be a boolean.");
  }

  if (!Number.isInteger(value.limit) || (value.limit as number) < 1 || (value.limit as number) > 10) {
    throw new ContractError("limit must be an integer between 1 and 10.");
  }

  return {
    query,
    maxPriceThb: value.maxPriceThb as number | null,
    inStockOnly: value.inStockOnly,
    limit: value.limit as number,
  };
}
