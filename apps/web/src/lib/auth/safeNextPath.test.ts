import { describe, expect, it } from "vitest";

import { safeNextPath } from "./safeNextPath";

describe("safeNextPath", () => {
  it("keeps a relative path with query and hash", () => {
    expect(safeNextPath("/board/123?tab=done#card-1")).toBe(
      "/board/123?tab=done#card-1",
    );
  });

  it("falls back to / for missing or external values", () => {
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath("")).toBe("/");
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath("//evil.example")).toBe("/");
  });

  it("rejects paths that URL parsing turns into another origin", () => {
    expect(safeNextPath("/\\evil.example")).toBe("/");
    expect(safeNextPath("/\t/evil.example")).toBe("/");
    expect(safeNextPath("/\n/evil.example")).toBe("/");
  });

  it("rejects dot-segment paths that normalize to a protocol-relative URL", () => {
    expect(safeNextPath("/..//evil.example")).toBe("/");
    expect(safeNextPath("/%2e%2e//evil.example")).toBe("/");
    expect(safeNextPath("/a/..//evil.example")).toBe("/");
    expect(safeNextPath("/.//evil.example")).toBe("/");
  });
});
