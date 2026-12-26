import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const PAGE = fileURLToPath(
  new URL("./(auth)/sign-in/page.tsx", import.meta.url),
);
const GLOBALS = fileURLToPath(new URL("./globals.css", import.meta.url));

const source = readFileSync(PAGE, "utf8");
const globals = readFileSync(GLOBALS, "utf8");

function token(name: string): string {
  const match = globals.match(new RegExp(`--color-${name}:\\s*([^;]+);`));
  return match?.[1]?.trim() ?? "";
}

describe("sign-in page", () => {
  it("keeps the sign-in contract a user depends on", () => {
    expect(source).toContain("Sign in to Teammate");
    expect(source).toContain("We email you a link that signs you in.");
    expect(source).toContain("Send sign-in link");
    expect(source).toContain('type="email"');
    expect(source).toContain('autoComplete="email"');
    expect(source).toContain("signInWithOtp");
    expect(source).toContain("/auth/callback");
  });

  it("posts demo access to the server without shipping credentials", () => {
    expect(source).toContain('action="/auth/demo"');
    expect(source).toContain('method="post"');
    expect(source).toContain("Try the demo board");
    expect(source).not.toContain("signInWithPassword");
    expect(source).not.toContain("developer@teammate.local");
    expect(source).not.toContain("local-dev-password");
    expect(source).not.toContain("SUPABASE_DEMO_");
    expect(source).not.toContain("Demo access is local-only");
    expect(source).toContain("Create a workspace after you sign in");
  });

  it("lets visitors get back to the landing page", () => {
    expect(source).toContain('href="/"');
    expect(source).toContain("Back");
  });

  it("styles itself from the design tokens, not a private palette", () => {
    const privatePalette = /(?:text|bg|border)-(?:zinc|teal|red|slate|gray)-\d{3}/;

    expect(source).not.toMatch(privatePalette);
    expect(source).toContain("var(--color-");
  });

  it("names a token that actually exists", () => {
    const used = [...source.matchAll(/var\(--color-([\w-]+)\)/g)].map(
      (match) => match[1] ?? "",
    );

    expect(used.length).toBeGreaterThan(0);
    for (const name of used) {
      expect(token(name), `--color-${name}`).not.toBe("");
    }
  });
});