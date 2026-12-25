// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RoleSelector } from "./RoleSelector";
import {
  isUserId,
  isWorkspaceId,
  isWorkspaceRole,
  type UserId,
  type WorkspaceId,
  type WorkspaceRole,
} from "@teammate/shared";
import type { MemberSummary } from "@/lib/workspaces/memberRepository";

afterEach(cleanup);

const WORKSPACE_ID = "aaaaaaaa-1111-4111-8111-111111111111";
const USER_1 = "bbbbbbbb-2222-4222-8222-222222222222";
const USER_2 = "cccccccc-3333-4333-8333-333333333333";
const USER_3 = "dddddddd-4444-4444-8444-444444444444";
const USER_4 = "eeeeeeee-5555-4555-8555-555555555555";

function toWorkspaceId(raw: string): WorkspaceId {
  if (!isWorkspaceId(raw)) throw new Error("invalid workspace id");
  return raw;
}

function toUserId(raw: string): UserId {
  if (!isUserId(raw)) throw new Error("invalid user id");
  return raw;
}

function member(
  role: WorkspaceRole,
  userId: UserId = toUserId(USER_1),
  displayName = "kd",
): MemberSummary {
  return { userId, displayName, email: "kd@example.com", role };
}

const ROLES: WorkspaceRole[] = ["owner", "admin", "member", "viewer"];

describe("RoleSelector role coverage", () => {
  it("renders an option for every WorkspaceRole", () => {
    render(
      <RoleSelector
        workspaceId={toWorkspaceId(WORKSPACE_ID)}
        members={[
          member("owner", toUserId(USER_1), "Owner"),
          member("owner", toUserId(USER_2), "Other Owner"),
        ]}
        currentRole="owner"
        currentUserId={toUserId(USER_1)}
        onChange={() => {}}
      />,
    );

    const select = screen.getByLabelText("Role for Owner");
    const options = select.querySelectorAll("option");
    const rendered = [...options].map((o) => o.textContent ?? "");

    for (const role of ROLES) expect(rendered).toContain(role);
    for (const value of rendered) expect(isWorkspaceRole(value)).toBe(true);
  });

  it("badges every WorkspaceRole it renders", () => {
    const users = [USER_1, USER_2, USER_3, USER_4];
    const { container } = render(
      <RoleSelector
        workspaceId={toWorkspaceId(WORKSPACE_ID)}
        members={ROLES.map((r, i) => member(r, toUserId(users[i] ?? USER_1)))}
        currentRole="owner"
        currentUserId={toUserId(USER_4)}
        onChange={() => {}}
      />,
    );

    const badges = [...container.querySelectorAll("tbody tr > td:nth-child(3) > span")];
    const badgeText = badges.map((s) => (s.textContent ?? "").trim());
    expect(badgeText).toEqual(ROLES);
  });

  it("hides the selector from members who cannot manage roles", () => {
    const { container } = render(
      <RoleSelector
        workspaceId={toWorkspaceId(WORKSPACE_ID)}
        members={[member("member")]}
        currentRole="member"
        currentUserId={toUserId(USER_1)}
        onChange={() => {}}
      />,
    );

    expect(container.firstChild).toBe(null);
  });

  it("passes a real role to onChange rather than a raw string", async () => {
    const onChange = vi.fn();
    render(
      <RoleSelector
        workspaceId={toWorkspaceId(WORKSPACE_ID)}
        members={[member("member", toUserId(USER_1)), member("owner", toUserId(USER_2))]}
        currentRole="admin"
        currentUserId={toUserId(USER_2)}
        onChange={onChange}
      />,
    );

    const memberSelect = screen
      .getAllByRole("combobox")
      .find((s): s is HTMLSelectElement => s instanceof HTMLSelectElement && s.id === `role-${USER_1}`);
    if (!memberSelect) throw new Error("expected a select for the member row");
    memberSelect.value = "viewer";
    memberSelect.dispatchEvent(new Event("change", { bubbles: true }));

    expect(onChange).toHaveBeenCalledWith(
      WORKSPACE_ID,
      USER_1,
      "viewer",
    );
    expect(isWorkspaceRole("viewer")).toBe(true);
  });
});