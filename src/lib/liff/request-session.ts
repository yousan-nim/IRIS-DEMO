import { lineSessionCookie } from "./session.ts";

const LINE_USER_ID_PATTERN = /^U[0-9a-f]{32}$/;
const MAX_SESSION_COOKIES = 4;

function sessionTokens(request: Request): string[] | null {
  const encodedTokens = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith(`${lineSessionCookie.name}=`))
    .map((cookie) => cookie.slice(lineSessionCookie.name.length + 1))
    .filter(Boolean);

  if (
    encodedTokens.length < 1 ||
    encodedTokens.length > MAX_SESSION_COOKIES
  ) {
    return null;
  }

  const tokens = new Set<string>();
  for (const encodedToken of encodedTokens) {
    try {
      tokens.add(decodeURIComponent(encodedToken));
    } catch {
      // Ignore a malformed historical cookie when another valid one exists.
    }
  }
  return [...tokens];
}

export function authenticatedLineUser(
  request: Request,
  readSession: (token: string) => string,
): string | null {
  const tokens = sessionTokens(request);
  if (!tokens?.length) {
    return null;
  }

  const users = new Set<string>();
  for (const token of tokens) {
    try {
      const lineUserId = readSession(token);
      if (LINE_USER_ID_PATTERN.test(lineUserId)) {
        users.add(lineUserId);
      }
    } catch {
      // A stale or forged cookie must not block a separate valid session.
    }

    if (users.size > 1) {
      return null;
    }
  }

  return users.size === 1 ? [...users][0] ?? null : null;
}
