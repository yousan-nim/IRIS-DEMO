import {
  LineWebhookContractError,
  parseLineWebhook,
  type LineProductQuestionEvent,
} from "./contracts.ts";

const MAX_WEBHOOK_BYTES = 2 * 1024 * 1024;

type VerifySignature = (
  body: string,
  channelSecret: string,
  signature: string,
) => boolean;

export type LineWebhookHandlerDependencies = {
  channelSecret: string;
  verifySignature: VerifySignature;
  claim: (event: LineProductQuestionEvent) => Promise<boolean>;
  schedule: (task: () => Promise<void>) => void;
  process: (event: LineProductQuestionEvent) => Promise<void>;
};

type ErrorCode =
  | "INVALID_SIGNATURE"
  | "INVALID_WEBHOOK"
  | "INTERNAL_ERROR";

function jsonResponse(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function errorResponse(status: number, code: ErrorCode, message: string): Response {
  return jsonResponse({ error: { code, message } }, status);
}

export async function handleLineWebhookRequest(
  request: Request,
  dependencies: LineWebhookHandlerDependencies,
): Promise<Response> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_WEBHOOK_BYTES) {
    return errorResponse(400, "INVALID_WEBHOOK", "Invalid LINE webhook payload.");
  }

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_WEBHOOK_BYTES) {
    return errorResponse(400, "INVALID_WEBHOOK", "Invalid LINE webhook payload.");
  }

  const signature = request.headers.get("x-line-signature");
  if (
    !signature ||
    !dependencies.channelSecret ||
    !dependencies.verifySignature(rawBody, dependencies.channelSecret, signature)
  ) {
    return errorResponse(
      401,
      "INVALID_SIGNATURE",
      "A valid LINE webhook signature is required.",
    );
  }

  let events: LineProductQuestionEvent[];
  try {
    events = parseLineWebhook(JSON.parse(rawBody) as unknown);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof LineWebhookContractError) {
      return errorResponse(400, "INVALID_WEBHOOK", "Invalid LINE webhook payload.");
    }
    return errorResponse(500, "INTERNAL_ERROR", "The webhook could not be completed.");
  }

  try {
    for (const event of events) {
      // LINE OA Manager handles this exact keyword with the product carousel.
      if (event.question.trim() === "ดูสินค้า") {
        continue;
      }

      const shouldProcess = await dependencies.claim(event);
      if (shouldProcess) {
        dependencies.schedule(() => dependencies.process(event));
      }
    }
  } catch {
    return errorResponse(500, "INTERNAL_ERROR", "The webhook could not be completed.");
  }

  return jsonResponse({ ok: true }, 200);
}
