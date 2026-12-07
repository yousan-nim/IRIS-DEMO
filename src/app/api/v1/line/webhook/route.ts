import { after } from "next/server";
import { createLineWebhookRuntime } from "@/lib/line/runtime.ts";
import { readLineRuntimeConfig } from "@/lib/line/runtime-config.ts";
import { handleLineWebhookRequest } from "@/lib/line/webhook-handler.ts";

function unavailableResponse(): Response {
  return Response.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "The webhook could not be completed.",
      },
    },
    {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

export async function POST(request: Request): Promise<Response> {
  try {
    const runtime = createLineWebhookRuntime(readLineRuntimeConfig(), {
      schedule: (task) => after(task),
    });
    return await handleLineWebhookRequest(request, runtime);
  } catch {
    return unavailableResponse();
  }
}
