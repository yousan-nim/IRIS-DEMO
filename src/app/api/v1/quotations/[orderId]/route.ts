import { createClient } from "@supabase/supabase-js";
import type { RpcInvoker } from "@/lib/supabase/rpc.ts";
import { handleQuotationDownloadRequest } from "@/lib/quotation/http.ts";
import {
  loadQuotationFonts,
  renderQuotationPdf,
} from "@/lib/quotation/pdf.ts";
import { getLineOrderQuotation } from "@/lib/quotation/quotation.ts";
import { readQuotationRuntimeConfig } from "@/lib/quotation/runtime-config.ts";

let fontPromise: ReturnType<typeof loadQuotationFonts> | undefined;

function fonts() {
  fontPromise ??= loadQuotationFonts();
  return fontPromise;
}

function unavailableResponse(): Response {
  return Response.json(
    {
      error: {
        code: "QUOTATION_FAILED",
        message: "The quotation is unavailable.",
      },
    },
    {
      status: 500,
      headers: {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}

export async function GET(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
): Promise<Response> {
  try {
    const config = readQuotationRuntimeConfig();
    const supabase = createClient(config.supabaseUrl, config.supabaseSecretKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    });
    const rpc: RpcInvoker = (name, args) => supabase.rpc(name, args);
    const { orderId } = await context.params;

    return await handleQuotationDownloadRequest(request, orderId, {
      tokenSecret: config.tokenSecret,
      getQuotation: (requestedOrderId, lineUserId) =>
        getLineOrderQuotation(rpc, requestedOrderId, lineUserId),
      renderPdf: async (quotation) =>
        renderQuotationPdf(quotation, await fonts()),
    });
  } catch {
    return unavailableResponse();
  }
}
