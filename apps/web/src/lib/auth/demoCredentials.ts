function readServerEnv(): Record<string, string | undefined> {
  return typeof process !== "undefined" && process.env ? process.env : {};
}

export interface DemoCredentials {
  readonly email: string;
  readonly password: string;
}

export function readDemoCredentials(): DemoCredentials | null {
  const source = readServerEnv();
  const email = source.SUPABASE_DEMO_EMAIL?.trim();
  const password = source.SUPABASE_DEMO_PASSWORD;

  if (!email || !password) {
    return null;
  }

  return { email, password };
}
