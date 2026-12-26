import { afterEach, describe, expect, it, vi } from "vitest";

import { readPublicEnvSafe } from "./env";

const PUBLIC_PREFIX = "NEXT_PUBLIC_";

function publicKey(name: string): string {
  return `${PUBLIC_PREFIX}${name}`;
}

describe("readPublicEnvSafe", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns the public Supabase and API configuration", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.com");

    expect(readPublicEnvSafe()).toEqual({
      supabaseUrl: "https://project.supabase.co",
      supabaseAnonKey: "anon-key",
      apiBaseUrl: "https://api.example.com",
    });
  });

  it("allows server-only demo credentials without the public prefix", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    vi.stubEnv("SUPABASE_DEMO_EMAIL", "developer@teammate.local");
    vi.stubEnv("SUPABASE_DEMO_PASSWORD", "local-dev-password");

    expect(readPublicEnvSafe().supabaseUrl).toBe("https://project.supabase.co");
  });

  it.each([
    publicKey("SUPABASE_SERVICE_ROLE_KEY"),
    publicKey("SUPABASE_ANON_SECRET"),
    publicKey("DEMO_PASSWORD"),
    publicKey("SUPABASE_DEMO_EMAIL"),
  ])("refuses to expose %s", (key) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    vi.stubEnv(key, "leaked-value");

    expect(() => readPublicEnvSafe()).toThrow(`Refusing to expose ${key}`);
  });

  it("reports missing required public keys", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    expect(() => readPublicEnvSafe()).toThrow(
      "Missing required public env: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY",
    );
  });
});
