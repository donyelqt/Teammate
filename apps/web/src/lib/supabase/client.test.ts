// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const createBrowserClient = vi.fn((url: string, key: string) => ({
  url,
  key,
}));

vi.mock("@supabase/ssr", () => ({
  createBrowserClient: (url: string, key: string) =>
    createBrowserClient(url, key),
}));

vi.mock("@/lib/env", () => ({
  readPublicEnvSafe: () => ({
    supabaseUrl: "https://test.supabase.co",
    supabaseAnonKey: "anon-key",
    apiBaseUrl: "http://localhost:8787",
  }),
}));

async function load(): Promise<() => SupabaseClient> {
  vi.resetModules();
  const mod = await import("./client");
  return mod.createClient as unknown as () => SupabaseClient;
}

describe("createClient singleton", () => {
  beforeEach(() => {
    createBrowserClient.mockClear();
  });

  it("returns the same client for repeated calls within one module load", async () => {
    const createClient = await load();

    const first = createClient();
    const second = createClient();

    expect(first).toBe(second);
    expect(createBrowserClient).toHaveBeenCalledTimes(1);
  });

  it("constructs the underlying browser client once with the public env", async () => {
    const createClient = await load();
    createClient();

    expect(createBrowserClient).toHaveBeenCalledWith(
      "https://test.supabase.co",
      "anon-key",
    );
  });
});
