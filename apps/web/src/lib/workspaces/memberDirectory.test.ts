// @vitest-environment node
import { describe, expect, it } from "vitest";

describe("workspace member directory rows", () => {
  it("maps user_id, email, display_name and role onto a MemberSummary", async () => {
    const { toMemberRows } = await import("./memberDirectory");
    const rows = toMemberRows([
      {
        user_id: "99999999-9999-9999-9999-999999999999",
        email: "developer@teammate.local",
        display_name: "KD",
        role: "admin",
      },
    ]);

    expect(rows).toEqual([
      {
        userId: "99999999-9999-9999-9999-999999999999",
        displayName: "KD",
        email: "developer@teammate.local",
        role: "admin",
      },
    ]);
  });

  it("defaults a null display_name and email to empty strings", async () => {
    const { toMemberRows } = await import("./memberDirectory");
    const rows = toMemberRows([
      {
        user_id: "99999999-9999-9999-9999-999999999999",
        email: null,
        display_name: null,
        role: "viewer",
      },
    ]);

    expect(rows[0]?.email).toBe("");
    expect(rows[0]?.displayName).toBe("");
  });

  it("drops a row whose user id or role fails its guard", async () => {
    const { toMemberRows } = await import("./memberDirectory");
    const rows = toMemberRows([
      {
        user_id: "not-a-uuid",
        email: "bad@example.com",
        display_name: "Bad",
        role: "admin",
      },
      {
        user_id: "99999999-9999-9999-9999-999999999999",
        email: "kd@example.com",
        display_name: "KD",
        role: "emperor",
      },
    ]);

    expect(rows).toEqual([]);
  });
});