import { handleLineAuthRequest } from "@/lib/liff/auth-handler.ts";
import { readLiffRuntimeConfig } from "@/lib/liff/runtime-config.ts";
import { createLiffRuntime } from "@/lib/liff/runtime.ts";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  try {
    const dependencies = createLiffRuntime(readLiffRuntimeConfig());
    return handleLineAuthRequest(request, {
      verifyIdToken: dependencies.verifyIdToken,
      ensureAccount: dependencies.ensureAccount,
      createSession: dependencies.createSession,
      secureCookies: process.env.NODE_ENV === "production",
    });
  } catch {
    return Response.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "ไม่สามารถเริ่มระบบตะกร้าได้",
        },
      },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
