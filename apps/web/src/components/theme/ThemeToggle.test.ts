import { describe, expect, it } from "vitest";

import { THEME_COOKIE, nextTheme, resolveTheme } from "./ThemeToggle";

describe("resolveTheme", () => {
  it("lets an explicit dark attribute beat a light OS preference", () => {
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("lets an explicit light attribute beat a dark OS preference", () => {
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("follows the OS when no attribute is set", () => {
    expect(resolveTheme(null, true)).toBe("dark");
    expect(resolveTheme(null, false)).toBe("light");
  });

  it("falls back to the OS for an unrecognized attribute value", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });
});

describe("nextTheme", () => {
  it("flips dark to light", () => {
    expect(nextTheme("dark")).toBe("light");
  });

  it("flips light to dark", () => {
    expect(nextTheme("light")).toBe("dark");
  });
});

describe("theme cookie contract", () => {
  it("matches the cookie the root layout init script reads", () => {
    expect(THEME_COOKIE).toBe("teammate-theme");
  });
});
