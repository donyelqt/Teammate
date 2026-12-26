import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { exchangeCodeForSession } = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession } }),
}));

import { GET } from "./route";

function callbackRequest(next?: string, code?: string) {
  const url = new URL("http://localhost/auth/callback");
  if (next !== undefined) {
    url.searchParams.set("next", next);
  }
  if (code !== undefined) {
    url.searchParams.set("code", code);
  }
  return new NextRequest(url.toString());
}

describe("auth callback GET", () => {
  it("rejects an external next value and falls back to /", async () => {
    const response = await GET(callbackRequest("https://evil.example"));
    const location = response.headers.get("location");
    expect(location).toContain("next=%2F&error=missing_code");
    expect(location).not.toContain("evil.example");
  });

  it("rejects a protocol-relative next value", async () => {
    const response = await GET(callbackRequest("//evil.example"));
    const location = response.headers.get("location");
    expect(location).toContain("next=%2F&error=missing_code");
    expect(location).not.toContain("evil.example");
  });

  it("rejects a dot-segment next value that normalizes to protocol-relative", async () => {
    const response = await GET(callbackRequest("/..//evil.example"));
    const location = response.headers.get("location");
    expect(location).toContain("next=%2F&error=missing_code");
    expect(location).not.toContain("evil.example");
  });

  it("keeps a safe relative next", async () => {
    const response = await GET(callbackRequest("/board/123"));
    const location = response.headers.get("location");
    expect(location).toContain("next=%2Fboard%2F123&error=missing_code");
  });

  it("falls back to / when next is absent", async () => {
    const response = await GET(callbackRequest());
    const location = response.headers.get("location");
    expect(location).toContain("next=%2F&error=missing_code");
  });

  it("redirects with a stable code when exchanging the code fails", async () => {
    exchangeCodeForSession.mockResolvedValue({
      error: { message: "provider detail should not leak" },
    });

    const response = await GET(callbackRequest("/board/123", "bad-code"));
    const location = response.headers.get("location") ?? "";

    expect(location).toContain("error=link_failed");
    expect(location).not.toContain("provider");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
