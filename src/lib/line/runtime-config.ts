export type LineRuntimeConfig = {
  channelSecret: string;
  channelAccessToken: string;
  supabaseUrl: string;
  supabaseSecretKey: string;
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
  return {
    channelSecret: required(environment, "LINE_CHANNEL_SECRET"),
    channelAccessToken: required(environment, "LINE_CHANNEL_ACCESS_TOKEN"),
    supabaseUrl: required(environment, "NEXT_PUBLIC_SUPABASE_URL"),
    supabaseSecretKey: required(environment, "SUPABASE_SECRET_KEY"),
  };
}
