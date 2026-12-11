import type { LineOrderQuotation } from "./quotation.ts";
import { QuotationTokenError, readQuotationToken } from "./token.ts";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type QuotationDownloadDependencies = {
  tokenSecret: string;
  nowMs?: number;
  getQuotation: (
    orderId: string,
    lineUserId: string,
  ) => Promise<LineOrderQuotation | null>;
  renderPdf: (quotation: LineOrderQuotation) => Promise<Uint8Array>;
};

type ErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "QUOTATION_NOT_FOUND"
  | "QUOTATION_FAILED";

function responseHeaders(): HeadersInit {
  return {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
}

function errorResponse(
  status: number,
  code: ErrorCode,
  message: string,
): Response {
  return Response.json(
    { error: { code, message } },
    { status, headers: responseHeaders() },
  );
}

export async function handleQuotationDownloadRequest(
  request: Request,
  orderId: string,
  dependencies: QuotationDownloadDependencies,
): Promise<Response> {
  let token: string | null;
  try {
    token = new URL(request.url).searchParams.get("token");
  } catch {
    return errorResponse(400, "INVALID_REQUEST", "Invalid quotation request.");
  }
  if (!UUID_PATTERN.test(orderId) || !token || token.length > 2_048) {
    return errorResponse(400, "INVALID_REQUEST", "Invalid quotation request.");
  }

  let lineUserId: string;
  try {
    lineUserId = readQuotationToken(
      token,
      orderId,
      dependencies.tokenSecret,
      dependencies.nowMs,
    ).lineUserId;
  } catch (error) {
    if (error instanceof QuotationTokenError) {
      return errorResponse(
        401,
        "UNAUTHORIZED",
        "The quotation link is invalid or expired.",
      );
    }
    return errorResponse(500, "QUOTATION_FAILED", "The quotation is unavailable.");
  }

  try {
    const quotation = await dependencies.getQuotation(orderId, lineUserId);
    if (!quotation) {
      return errorResponse(
        404,
        "QUOTATION_NOT_FOUND",
        "The quotation was not found.",
      );
    }
    if (quotation.orderId !== orderId) {
      throw new Error("Quotation identity mismatch.");
    }
    const bytes = await dependencies.renderPdf(quotation);
    const filename = quotation.orderNumber.replace(/^ORD-/, "QT-");
    return new Response(Buffer.from(bytes), {
      status: 200,
      headers: {
        ...responseHeaders(),
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}.pdf"`,
        "Content-Length": String(bytes.byteLength),
      },
    });
  } catch {
    return errorResponse(500, "QUOTATION_FAILED", "The quotation is unavailable.");
  }
}
