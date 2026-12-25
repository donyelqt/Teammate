import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

import { GET } from "./route";

function callbackRequest(next?: string) {
  const url = new URL("http://localhost/auth/callback");
  if (next !== undefined) {
    url.searchParams.set("next", next);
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
});
