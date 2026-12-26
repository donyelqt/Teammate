import { afterEach, describe, expect, it, vi } from "vitest";

import { readDemoCredentials } from "./demoCredentials";

describe("readDemoCredentials", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns trimmed email and exact password when both are set", () => {
    vi.stubEnv("SUPABASE_DEMO_EMAIL", "  developer@teammate.local ");
    vi.stubEnv("SUPABASE_DEMO_PASSWORD", " local-dev-password ");

    expect(readDemoCredentials()).toEqual({
      email: "developer@teammate.local",
      password: " local-dev-password ",
    });
  });

  it("fails closed when either credential is missing or blank", () => {
    vi.stubEnv("SUPABASE_DEMO_EMAIL", "");
    vi.stubEnv("SUPABASE_DEMO_PASSWORD", "local-dev-password");
    expect(readDemoCredentials()).toBeNull();

    vi.stubEnv("SUPABASE_DEMO_EMAIL", "developer@teammate.local");
    vi.stubEnv("SUPABASE_DEMO_PASSWORD", "");
    expect(readDemoCredentials()).toBeNull();
  });
});
