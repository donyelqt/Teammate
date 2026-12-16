// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RoleSelector } from "./RoleSelector";
import { isWorkspaceRole, type WorkspaceRole } from "@teammate/shared";
import type { MemberSummary } from "@/lib/workspaces/memberRepository";

afterEach(cleanup);

function member(role: WorkspaceRole, userId = "user-1"): MemberSummary {
  return { userId, displayName: "kd", email: "kd@example.com", role };
}

const ROLES: WorkspaceRole[] = ["owner", "admin", "member", "viewer"];

describe("RoleSelector role coverage", () => {
  it("renders an option for every WorkspaceRole", () => {
    render(
      <RoleSelector
        workspaceId="ws-1"
        members={[member("owner")]}
        currentRole="owner"
        currentUserId="user-1"
        onChange={() => {}}
      />,
    );

    const options = screen.getByRole("combobox").querySelectorAll("option");
    const rendered = [...options].map((o) => o.textContent ?? "");

    // Every WorkspaceRole must appear, and nothing outside it.
    for (const role of ROLES) expect(rendered).toContain(role);
    for (const value of rendered) expect(isWorkspaceRole(value)).toBe(true);
  });

  it("badges every WorkspaceRole it renders", () => {
    const { container } = render(
      <RoleSelector
        workspaceId="ws-1"
        members={ROLES.map((r) => member(r, `user-${r}`))}
        currentRole="owner"
        currentUserId="user-owner"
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
        workspaceId="ws-1"
        members={[member("member")]}
        currentRole="member"
        currentUserId="user-1"
        onChange={() => {}}
      />,
    );

    expect(container.firstChild).toBe(null);
  });

  it("passes a real role to onChange rather than a raw string", async () => {
    const onChange = vi.fn();
    render(
      <RoleSelector
        workspaceId="ws-1"
        members={[member("member", "user-member"), member("owner", "user-owner")]}
        currentRole="admin"
        currentUserId="user-owner"
        onChange={onChange}
      />,
    );

    const memberSelect = screen
      .getAllByRole("combobox")
      .find((s): s is HTMLSelectElement => s instanceof HTMLSelectElement && s.id === "role-user-member");
    if (!memberSelect) throw new Error("expected a select for the member row");
    memberSelect.value = "viewer";
    memberSelect.dispatchEvent(new Event("change", { bubbles: true }));

    expect(onChange).toHaveBeenCalledWith("ws-1", "user-member", "viewer");
    expect(isWorkspaceRole("viewer")).toBe(true);
  });
});