export type QuotationRuntimeConfig = {
  supabaseUrl: string;
  supabaseSecretKey: string;
  tokenSecret: string;
};

export class QuotationRuntimeConfigurationError extends Error {
  constructor() {
    super("Quotation service is not configured.");
    this.name = "QuotationRuntimeConfigurationError";
  }
}

type Environment = Readonly<Record<string, string | undefined>>;

function required(environment: Environment, name: string): string {
  const value = environment[name]?.trim();
  if (!value) {
    throw new QuotationRuntimeConfigurationError();
  }
  return value;
}

export function readQuotationRuntimeConfig(
  environment: Environment = process.env,
): QuotationRuntimeConfig {
  const supabaseUrl = required(environment, "NEXT_PUBLIC_SUPABASE_URL");
  const supabaseSecretKey = required(environment, "SUPABASE_SECRET_KEY");
  const tokenSecret = required(environment, "LINE_SESSION_SECRET");
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(supabaseUrl);
  } catch {
    throw new QuotationRuntimeConfigurationError();
  }
  if (
    tokenSecret.length < 32 ||
    !["http:", "https:"].includes(parsedUrl.protocol) ||
    parsedUrl.username ||
    parsedUrl.password
  ) {
    throw new QuotationRuntimeConfigurationError();
  }

  return { supabaseUrl, supabaseSecretKey, tokenSecret };
}
