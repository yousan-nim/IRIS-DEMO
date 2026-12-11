export type LineRuntimeConfig = {
  channelSecret: string;
  channelAccessToken: string;
  supabaseUrl: string;
  supabaseSecretKey: string;
  quotationSecret: string;
  appBaseUrl: string;
};

export class LineRuntimeConfigurationError extends Error {
  constructor() {
    super("LINE webhook is not configured.");
    this.name = "LineRuntimeConfigurationError";
  }
}

type Environment = Readonly<Record<string, string | undefined>>;

function required(environment: Environment, name: string): string {
  const value = environment[name]?.trim();
  if (!value) {
    throw new LineRuntimeConfigurationError();
  }
  return value;
}

export function readLineRuntimeConfig(
  environment: Environment = process.env,
): LineRuntimeConfig {
  const quotationSecret = required(environment, "LINE_SESSION_SECRET");
  if (quotationSecret.length < 32) {
    throw new LineRuntimeConfigurationError();
  }

  const configuredBaseUrl = environment.APP_BASE_URL?.trim();
  const vercelBaseUrl = environment.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  let appUrl: URL;
  try {
    appUrl = new URL(
      configuredBaseUrl ||
        (vercelBaseUrl ? `https://${vercelBaseUrl}` : "http://localhost:3000"),
    );
  } catch {
    throw new LineRuntimeConfigurationError();
  }
  if (
    appUrl.username ||
    appUrl.password ||
    !(
      appUrl.protocol === "https:" ||
      (appUrl.protocol === "http:" && appUrl.hostname === "localhost")
    )
  ) {
    throw new LineRuntimeConfigurationError();
  }

  return {
    channelSecret: required(environment, "LINE_CHANNEL_SECRET"),
    channelAccessToken: required(environment, "LINE_CHANNEL_ACCESS_TOKEN"),
    supabaseUrl: required(environment, "NEXT_PUBLIC_SUPABASE_URL"),
    supabaseSecretKey: required(environment, "SUPABASE_SECRET_KEY"),
    quotationSecret,
    appBaseUrl: appUrl.origin,
  };
}
