export type LiffRuntimeConfig = {
  lineLoginChannelId: string;
  sessionSecret: string;
  supabaseUrl: string;
  supabaseSecretKey: string;
};

export class LiffRuntimeConfigurationError extends Error {
  constructor() {
    super("LIFF cart is not configured.");
    this.name = "LiffRuntimeConfigurationError";
  }
}

type Environment = Readonly<Record<string, string | undefined>>;

function required(environment: Environment, name: string): string {
  const value = environment[name]?.trim();
  if (!value) {
    throw new LiffRuntimeConfigurationError();
  }
  return value;
}

export function readLiffRuntimeConfig(
  environment: Environment = process.env,
): LiffRuntimeConfig {
  const lineLoginChannelId = required(environment, "LINE_LOGIN_CHANNEL_ID");
  const sessionSecret = required(environment, "LINE_SESSION_SECRET");
  const supabaseUrl = required(environment, "NEXT_PUBLIC_SUPABASE_URL");
  const supabaseSecretKey = required(environment, "SUPABASE_SECRET_KEY");

  let parsedSupabaseUrl: URL;
  try {
    parsedSupabaseUrl = new URL(supabaseUrl);
  } catch {
    throw new LiffRuntimeConfigurationError();
  }

  if (
    !/^\d{5,20}$/.test(lineLoginChannelId) ||
    sessionSecret.length < 32 ||
    !["http:", "https:"].includes(parsedSupabaseUrl.protocol) ||
    parsedSupabaseUrl.username !== "" ||
    parsedSupabaseUrl.password !== ""
  ) {
    throw new LiffRuntimeConfigurationError();
  }

  return {
    lineLoginChannelId,
    sessionSecret,
    supabaseUrl,
    supabaseSecretKey,
  };
}
