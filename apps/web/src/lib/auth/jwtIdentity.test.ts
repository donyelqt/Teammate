import { describe, expect, it } from "vitest";
import type { UserId } from "@teammate/shared";
import { isUserId } from "@teammate/shared";

import { resolveJwtUserId } from "./jwtIdentity";

const USER_ID = "aaaaaaaa-1111-4111-8111-111111111111";

function toUserId(raw: string): UserId {
  if (!isUserId(raw)) throw new Error("invalid user id");
  return raw;
}

function tokenWith(sub: unknown): string {
  const payload = Buffer.from(JSON.stringify({ sub })).toString("base64url");
  return `header.${payload}.signature`;
}

describe("resolveJwtUserId", () => {
  it("returns the sub claim for a well-formed token", () => {
    expect(resolveJwtUserId(tokenWith(USER_ID))).toBe(toUserId(USER_ID));
  });

  it("returns null when the sub claim is not a branded user id", () => {
    expect(resolveJwtUserId(tokenWith("not-a-uuid"))).toBeNull();
  });

  it("returns null when the payload has no sub claim", () => {
    expect(resolveJwtUserId(tokenWith(undefined))).toBeNull();
  });

  it("returns null for a malformed token", () => {
    expect(resolveJwtUserId("not-a-token")).toBeNull();
    expect(resolveJwtUserId("")).toBeNull();
  });
});
