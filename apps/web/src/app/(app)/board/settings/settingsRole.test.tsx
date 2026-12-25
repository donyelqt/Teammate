// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

let workspaceListError: Error | null = null;
let updateRoleCalls = 0;
let updateRoleError: Error | null = null;
let membersResult: MemberSummary[] = [];
let workspaceRole: "owner" | "admin" | "member" | "viewer" = "owner";

const CURRENT_USER_ID = vi.hoisted(
  () => "33333333-3333-4333-8333-333333333333",
);

vi.mock("@/lib/auth/jwtIdentity", () => ({
  resolveJwtUserId: () => CURRENT_USER_ID,
}));

vi.mock("@/lib/workspaces/memberRepository", () => ({
  createMemberRepository: () => ({
    list: async () => {
      return membersResult;
    },
    updateRole: async (_workspaceId: string, userId: string, role: MemberSummary["role"]) => {
      updateRoleCalls += 1;
      if (updateRoleError) throw updateRoleError;
      membersResult = membersResult.map((m) =>
        m.userId === userId ? { ...m, role } : m,
      );
    },
    regenerateSlug: async () => "slug",
  }),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getSession: async () => ({
        data: { session: { access_token: "test-token" } },
      }),
    },
  }),
}));

vi.mock("@/lib/workspaces/workspaceRepository", () => ({
  createWorkspaceRepository: () => ({
    list: async () => {
      if (workspaceListError) throw workspaceListError;
      return [
        {
          id: "11111111-1111-4111-8111-111111111111",
          name: "Local Dev",
          slug: "slug",
          role: workspaceRole,
        },
      ];
    },
    create: async () => ({
      id: "11111111-1111-4111-8111-111111111111",
      name: "Local Dev",
      slug: "slug",
      role: "owner",
    }),
  }),
}));

vi.mock("@/lib/api/sessionClient", () => ({
  createAuthedApiClient: () => ({
    get: async () => [],
    post: async () => ({}),
    patch: async () => ({}),
    delete: async () => {},
    putVoid: async () => {},
  }),
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";

import type { MemberSummary } from "@/lib/workspaces/memberRepository";

import SettingsPage from "./page";

function renderWithQuery(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

import type { UserId, WorkspaceId } from "@teammate/shared";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111" as WorkspaceId;
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222" as UserId;
const OWNER_ID = "44444444-4444-4444-8444-444444444444" as UserId;
const SECOND_OWNER_ID = "55555555-5555-4555-8555-555555555555" as UserId;

  afterEach(() => {
    cleanup();
    workspaceListError = null;
    updateRoleCalls = 0;
    updateRoleError = null;
    membersResult = [];
    workspaceRole = "owner";
  });

describe("SettingsPage role mutation", () => {
  it("applies a successful role change and refetches the roster", async () => {
    membersResult = [
      {
        userId: OTHER_USER_ID,
        displayName: "Other User",
        email: "other@teammate.local",
        role: "member",
      },
    ];
    const searchParams = Promise.resolve({ workspaceId: WORKSPACE_ID });

    await act(async () => {
      renderWithQuery(
        <Suspense fallback={<div>loading</div>}>
          <SettingsPage searchParams={searchParams} />
        </Suspense>,
      );
    });

    const select = (await screen.findByLabelText(
      "Role for Other User",
    )) as HTMLSelectElement;
    expect(select.value).toBe("member");

    fireEvent.change(select, { target: { value: "admin" } });

    await waitFor(() => {
      expect(
        (screen.getByLabelText("Role for Other User") as HTMLSelectElement).value,
      ).toBe("admin");
    });
    expect(updateRoleCalls).toBe(1);
  });

  it("clears a previous role error when a new role change starts", async () => {
    updateRoleError = new Error("Only owners can change roles");
    membersResult = [
      {
        userId: OTHER_USER_ID,
        displayName: "Other User",
        email: "other@teammate.local",
        role: "member",
      },
    ];
    const searchParams = Promise.resolve({ workspaceId: WORKSPACE_ID });

    await act(async () => {
      renderWithQuery(
        <Suspense fallback={<div>loading</div>}>
          <SettingsPage searchParams={searchParams} />
        </Suspense>,
      );
    });

    const select = (await screen.findByLabelText(
      "Role for Other User",
    )) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "admin" } });

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Only owners can change roles");

    updateRoleError = null;
    fireEvent.change(select, { target: { value: "admin" } });

    await waitFor(() => {
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });

  it("hides owner options and owner/self rows from an admin", async () => {
    workspaceRole = "admin";
    membersResult = [
      {
        userId: OWNER_ID,
        displayName: "Owner",
        email: "owner@teammate.local",
        role: "owner",
      },
      {
        userId: CURRENT_USER_ID as UserId,
        displayName: "Admin",
        email: "admin@teammate.local",
        role: "admin",
      },
      {
        userId: OTHER_USER_ID,
        displayName: "Member",
        email: "member@teammate.local",
        role: "member",
      },
    ];
    const searchParams = Promise.resolve({ workspaceId: WORKSPACE_ID });

    await act(async () => {
      renderWithQuery(
        <Suspense fallback={<div>loading</div>}>
          <SettingsPage searchParams={searchParams} />
        </Suspense>,
      );
    });

    expect(screen.queryByLabelText("Role for Owner")).toBeNull();
    expect(screen.queryByLabelText("Role for Admin")).toBeNull();

    const memberSelect = (await screen.findByLabelText(
      "Role for Member",
    )) as HTMLSelectElement;
    const options = Array.from(memberSelect.options).map((option) => option.value);
    expect(options).toEqual(["admin", "member", "viewer"]);
    expect(options).not.toContain("owner");
  });

  it("lets an owner change their own role when another owner exists", async () => {
    workspaceRole = "owner";
    membersResult = [
      {
        userId: CURRENT_USER_ID as UserId,
        displayName: "Owner",
        email: "owner@teammate.local",
        role: "owner",
      },
      {
        userId: SECOND_OWNER_ID,
        displayName: "Second Owner",
        email: "second@teammate.local",
        role: "owner",
      },
      {
        userId: OTHER_USER_ID,
        displayName: "Member",
        email: "member@teammate.local",
        role: "member",
      },
    ];
    const searchParams = Promise.resolve({ workspaceId: WORKSPACE_ID });

    await act(async () => {
      renderWithQuery(
        <Suspense fallback={<div>loading</div>}>
          <SettingsPage searchParams={searchParams} />
        </Suspense>,
      );
    });

    const selfSelect = (await screen.findByLabelText(
      "Role for Owner",
    )) as HTMLSelectElement;
    expect(selfSelect.disabled).toBe(false);
    expect(Array.from(selfSelect.options).map((option) => option.value)).toEqual([
      "owner",
      "admin",
      "member",
      "viewer",
    ]);

    fireEvent.change(selfSelect, { target: { value: "admin" } });

    await waitFor(() => {
      expect(updateRoleCalls).toBe(1);
    });
  });

  it("keeps a sole owner's self row read-only but allows promoting another", async () => {
    workspaceRole = "owner";
    membersResult = [
      {
        userId: CURRENT_USER_ID as UserId,
        displayName: "Owner",
        email: "owner@teammate.local",
        role: "owner",
      },
      {
        userId: OTHER_USER_ID,
        displayName: "Member",
        email: "member@teammate.local",
        role: "member",
      },
    ];
    const searchParams = Promise.resolve({ workspaceId: WORKSPACE_ID });

    await act(async () => {
      renderWithQuery(
        <Suspense fallback={<div>loading</div>}>
          <SettingsPage searchParams={searchParams} />
        </Suspense>,
      );
    });

    expect(screen.queryByLabelText("Role for Owner")).toBeNull();

    const memberSelect = (await screen.findByLabelText(
      "Role for Member",
    )) as HTMLSelectElement;
    expect(memberSelect.disabled).toBe(false);

    fireEvent.change(memberSelect, { target: { value: "owner" } });

    await waitFor(() => {
      expect(updateRoleCalls).toBe(1);
    });
  });
});
