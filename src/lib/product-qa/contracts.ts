export class ContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ContractError";
  }
}

export type ProductQuestionRequest = {
  question: string;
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
