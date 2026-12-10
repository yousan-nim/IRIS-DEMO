import { AuthError, authorizeStaff } from "./auth.ts";
import {
  AIProviderError,
  createLlm,
  type ProductQuestionAnswer,
} from "../../app/api/llm/factory.ts";
import { ProductSearchError } from "../../app/api/llm/tools/search-products.ts";
import type { RpcInvoker } from "../supabase/rpc.ts";
import { ContractError, parseProductQuestionRequest } from "./contracts.ts";
import { createRateLimiter, type RateLimiter } from "./rate-limit.ts";

type AuthorizedCaller = {
  userId: string;
  rpc: RpcInvoker;
};

type Authorize = (authorizationHeader: string | null) => Promise<AuthorizedCaller>;
type Answer = (
  question: string,
  rpc: RpcInvoker,
) => Promise<ProductQuestionAnswer>;

export type ProductQuestionHandlerDependencies = {
  authorize: Authorize;
  answer: Answer;
  rateLimiter: RateLimiter;
};

type ErrorCode =
  | "INVALID_JSON"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "VALIDATION_ERROR"
  | "RATE_LIMITED"
  | "PRODUCT_SEARCH_FAILED"
  | "AI_PROVIDER_ERROR"
  | "INTERNAL_ERROR";

async function defaultAuthorize(
  authorizationHeader: string | null,
): Promise<AuthorizedCaller> {
  const staff = await authorizeStaff(authorizationHeader);
  return {
    userId: staff.userId,
    rpc: (name, args) => staff.supabase.rpc(name, args),
  };
}

const llm = createLlm();

const defaultDependencies: ProductQuestionHandlerDependencies = {
  authorize: defaultAuthorize,
  answer: llm.answerProductQuestion,
  rateLimiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
};

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function errorResponse(status: number, code: ErrorCode, message: string): Response {
  return jsonResponse({ error: { code, message } }, status);
}

export async function handleProductQuestionRequest(
  request: Request,
  dependencies: ProductQuestionHandlerDependencies = defaultDependencies,
): Promise<Response> {
  let requestJson: unknown;
  try {
    requestJson = await request.json();
  } catch {
    return errorResponse(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  let question: string;
  try {
    question = parseProductQuestionRequest(requestJson).question;
  } catch (error) {
    if (error instanceof ContractError) {
      return errorResponse(422, "VALIDATION_ERROR", error.message);
    }
    return errorResponse(500, "INTERNAL_ERROR", "The request could not be completed.");
  }

  try {
    const caller = await dependencies.authorize(
      request.headers.get("authorization"),
    );
    if (!dependencies.rateLimiter.consume(caller.userId)) {
      return errorResponse(
        429,
        "RATE_LIMITED",
        "Too many requests. Try again in one minute.",
      );
    }

    const result = await dependencies.answer(question, caller.rpc);
    return jsonResponse({
      data: {
        answer: result.answer,
        products: result.products,
        responseId: result.responseId,
      },
      meta: { model: result.model, toolCalls: result.toolCalls },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return errorResponse(error.status, error.code, error.message);
    }
    if (error instanceof ProductSearchError) {
      return errorResponse(
        502,
        "PRODUCT_SEARCH_FAILED",
        "Product search is temporarily unavailable.",
      );
    }
    if (error instanceof AIProviderError) {
      return errorResponse(
        502,
        "AI_PROVIDER_ERROR",
        "The AI service is temporarily unavailable.",
      );
    }
    return errorResponse(500, "INTERNAL_ERROR", "The request could not be completed.");
  }
}
