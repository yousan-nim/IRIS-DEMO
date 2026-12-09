const LINE_VERIFY_URL = "https://api.line.me/oauth2/v2.1/verify";
const LINE_USER_ID_PATTERN = /^U[0-9a-f]{32}$/;

export type LineIdentity = {
  lineUserId: string;
  displayName: string | null;
};

export type LineFetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export class LineIdentityError extends Error {
  readonly code: "INVALID_TOKEN" | "PROVIDER_UNAVAILABLE";

  constructor(code: "INVALID_TOKEN" | "PROVIDER_UNAVAILABLE") {
    super("LINE identity verification failed.");
    this.name = "LineIdentityError";
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type VerifyOptions = {
  nowSeconds?: number;
};

export async function verifyLineIdToken(
  idToken: string,
  channelId: string,
  fetcher: LineFetch = fetch,
  options: VerifyOptions = {},
): Promise<LineIdentity> {
  if (
    idToken.length < 16 ||
    idToken.length > 8_192 ||
    !/^\d{5,20}$/.test(channelId)
  ) {
    throw new LineIdentityError("INVALID_TOKEN");
  }

  let response: Response;
  try {
    response = await fetcher(LINE_VERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        id_token: idToken,
        client_id: channelId,
      }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    throw new LineIdentityError("PROVIDER_UNAVAILABLE");
  }

  if (!response.ok) {
    const code = response.status >= 400 && response.status < 500 && response.status !== 429
      ? "INVALID_TOKEN"
      : "PROVIDER_UNAVAILABLE";
    throw new LineIdentityError(code);
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    throw new LineIdentityError("PROVIDER_UNAVAILABLE");
  }

  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1_000);
  if (
    !isRecord(value) ||
    value.iss !== "https://access.line.me" ||
    value.aud !== channelId ||
    typeof value.sub !== "string" ||
    !LINE_USER_ID_PATTERN.test(value.sub) ||
    !Number.isSafeInteger(value.exp) ||
    (value.exp as number) <= nowSeconds ||
    !(value.name === undefined || typeof value.name === "string")
  ) {
    throw new LineIdentityError("INVALID_TOKEN");
  }

  return {
    lineUserId: value.sub,
    displayName: typeof value.name === "string" ? value.name : null,
  };
}
