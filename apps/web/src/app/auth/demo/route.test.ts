import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { createClient, signInWithPassword } = vi.hoisted(() => ({
  createClient: vi.fn(),
  signInWithPassword: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient }));

import { POST } from "./route";

function demoRequest(options: { next?: string; origin?: string } = {}) {
  const body = new URLSearchParams();
  if (options.next !== undefined) {
    body.set("next", options.next);
  }

  return new NextRequest("http://localhost/auth/demo", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: options.origin ?? "http://localhost",
    },
    body,
  });
}

function responseLocation(response: Response): URL {
  return new URL(response.headers.get("location") ?? "");
}

describe("demo auth POST", () => {
  beforeEach(() => {
    createClient.mockResolvedValue({ auth: { signInWithPassword } });
    signInWithPassword.mockResolvedValue({ error: null });
    vi.stubEnv("SUPABASE_DEMO_EMAIL", "developer@teammate.local");
    vi.stubEnv("SUPABASE_DEMO_PASSWORD", "local-dev-password");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("signs in server-side and redirects to a safe next path", async () => {
    const response = await POST(demoRequest({ next: "/board/123" }));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("http://localhost/board/123");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(createClient).toHaveBeenCalledTimes(1);
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: "developer@teammate.local",
      password: "local-dev-password",
    });
  });

  it("rejects an external next value and sends the visitor to /", async () => {
    const response = await POST(demoRequest({ next: "https://evil.example" }));

    expect(responseLocation(response).pathname).toBe("/");
    expect(response.headers.get("location")).not.toContain("evil.example");
    expect(signInWithPassword).toHaveBeenCalledTimes(1);
  });

  it("rejects a normalized protocol-relative next value", async () => {
    const response = await POST(demoRequest({ next: "/..//evil.example" }));

    expect(responseLocation(response).origin).toBe("http://localhost");
    expect(responseLocation(response).pathname).toBe("/");
    expect(response.headers.get("location")).not.toContain("evil.example");
  });

  it("rejects a cross-origin POST before creating a session", async () => {
    const response = await POST(demoRequest({ origin: "https://evil.example" }));

    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(createClient).not.toHaveBeenCalled();
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("rejects a POST without an Origin header", async () => {
    const request = demoRequest();
    request.headers.delete("origin");

    const response = await POST(request);

    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(createClient).not.toHaveBeenCalled();
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("fails closed without server credentials", async () => {
    vi.stubEnv("SUPABASE_DEMO_EMAIL", "");
    vi.stubEnv("SUPABASE_DEMO_PASSWORD", "");

    const response = await POST(demoRequest({ next: "/board/123" }));
    const location = responseLocation(response);

    expect(response.status).toBe(303);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(location.pathname).toBe("/sign-in");
    expect(location.searchParams.get("next")).toBe("/board/123");
    expect(location.searchParams.get("error")).toBe("demo_unavailable");
    expect(createClient).not.toHaveBeenCalled();
  });

  it("returns a generic error when Supabase rejects the credentials", async () => {
    signInWithPassword.mockResolvedValue({
      error: { message: "Invalid login credentials" },
    });

    const response = await POST(demoRequest());
    const location = responseLocation(response);

    expect(location.pathname).toBe("/sign-in");
    expect(location.searchParams.get("error")).toBe("demo_failed");
    expect(location.searchParams.get("next")).toBe("/");
    expect(response.headers.get("location")).not.toContain("Invalid");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
