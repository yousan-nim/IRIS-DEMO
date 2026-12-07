import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export class AuthError extends Error {
  readonly code: "UNAUTHENTICATED" | "FORBIDDEN";
  readonly status: 401 | 403;

  constructor(code: "UNAUTHENTICATED" | "FORBIDDEN", message: string) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.status = code === "UNAUTHENTICATED" ? 401 : 403;
  }
}

export type AuthorizedStaff = {
  userId: string;
  role: string;
  supabase: SupabaseClient;
};

export function parseBearerToken(header: string | null): string {
  const match = header?.trim().match(/^Bearer ([^\s]+)$/i);
  if (!match) {
    throw new AuthError("UNAUTHENTICATED", "A valid bearer access token is required.");
  }
  return match[1];
}

export async function authorizeStaff(authorizationHeader: string | null): Promise<AuthorizedStaff> {
  const accessToken = parseBearerToken(authorizationHeader);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new Error("Supabase server configuration is missing.");
  }

  const supabase = createClient(url, publishableKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser(accessToken);
  if (userError || !user) {
    throw new AuthError("UNAUTHENTICATED", "A valid bearer access token is required.");
  }

  const { data: staff, error: staffError } = await supabase
    .from("staff_members")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (staffError || !staff) {
    throw new AuthError("FORBIDDEN", "Staff access is required.");
  }

  return { userId: user.id, role: staff.role, supabase };
}
