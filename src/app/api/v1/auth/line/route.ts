import { handleLineAuthRequest } from "@/lib/liff/auth-handler.ts";
import { readLiffRuntimeConfig } from "@/lib/liff/runtime-config.ts";
import { createLiffRuntime } from "@/lib/liff/runtime.ts";
import { createRateLimiter } from "@/lib/product-qa/rate-limit.ts";

const authRateLimiter = createRateLimiter({ limit: 20, windowMs: 60_000 });

function requestAddress(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  const forwardedIp = request.headers.get("x-forwarded-for")
    ?.split(",", 1)[0]
    ?.trim();
  return forwardedIp || "unknown";
}

export async function POST(request: Request): Promise<Response> {
  try {
    const dependencies = createLiffRuntime(readLiffRuntimeConfig());
    return handleLineAuthRequest(request, {
      allowRequest: (authRequest) =>
        authRateLimiter.consume(requestAddress(authRequest)),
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
