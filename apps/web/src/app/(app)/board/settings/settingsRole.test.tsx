// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

let workspaceListError: Error | null = null;
let updateRoleCalls = 0;
let updateRoleError: Error | null = null;
let membersResult: MemberSummary[] = [];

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
      getSession: async () => ({ data: { session: null } }),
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
          role: "owner",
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

  afterEach(() => {
    cleanup();
    workspaceListError = null;
    updateRoleCalls = 0;
    updateRoleError = null;
    membersResult = [];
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
});
