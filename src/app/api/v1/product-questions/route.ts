import { handleProductQuestionRequest } from "@/lib/product-qa/http-handler.ts";

export async function POST(request: Request): Promise<Response> {
  return handleProductQuestionRequest(request);
}
