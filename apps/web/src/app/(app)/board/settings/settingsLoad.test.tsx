// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

let listCalls = 0;
let workspaceListError: Error | null = null;
let updateRoleCalls = 0;
let updateRoleError: Error | null = null;
let membersResult: Array<{
  userId: string;
  displayName: string;
  email: string;
  role: "owner" | "admin" | "member" | "viewer";
}> = [];

vi.mock("@/lib/workspaces/memberRepository", () => ({
  createMemberRepository: () => ({
    list: async () => {
      listCalls += 1;
      return membersResult;
    },
    updateRole: async () => {
      updateRoleCalls += 1;
      if (updateRoleError) throw updateRoleError;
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

import SettingsPage from "./page";

function renderWithQuery(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";

  afterEach(() => {
    cleanup();
    listCalls = 0;
    workspaceListError = null;
    updateRoleCalls = 0;
    updateRoleError = null;
    membersResult = [];
});

describe("SettingsPage load", () => {
  it("loads the workspace once and does not refetch on every render", async () => {
    const searchParams = Promise.resolve({ workspaceId: WORKSPACE_ID });

    await act(async () => {
      renderWithQuery(
        <Suspense fallback={<div>loading</div>}>
          <SettingsPage searchParams={searchParams} />
        </Suspense>,
      );
    });

    await waitFor(() => expect(listCalls).toBeGreaterThan(0), { timeout: 3000 });

    await new Promise((resolve) => setTimeout(resolve, 800));

    expect(listCalls).toBe(1);
  });

  it("shows a message instead of loading when the workspace id is absent", async () => {
    const searchParams = Promise.resolve({});

    await act(async () => {
      renderWithQuery(
        <Suspense fallback={<div>loading</div>}>
          <SettingsPage searchParams={searchParams} />
        </Suspense>,
      );
    });

    expect(
      await screen.findByText("Choose a board to open its workspace settings."),
    ).toBeTruthy();
    expect(listCalls).toBe(0);
  });

  it("treats a malformed workspace id as absent", async () => {
    const searchParams = Promise.resolve({ workspaceId: "not-a-uuid" });

    await act(async () => {
      renderWithQuery(
        <Suspense fallback={<div>loading</div>}>
          <SettingsPage searchParams={searchParams} />
        </Suspense>,
      );
    });

    expect(
      await screen.findByText("Choose a board to open its workspace settings."),
    ).toBeTruthy();
    expect(listCalls).toBe(0);
  });

  it("shows the workspace list error instead of loading forever when members succeed", async () => {
    workspaceListError = new Error("Failed to list workspaces");
    membersResult = [
      {
        userId: "99999999-9999-9999-9999-999999999999",
        displayName: "Dev User",
        email: "dev@teammate.local",
        role: "owner",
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

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Failed to list workspaces");
    expect(screen.queryByText("Loading settings…")).toBeNull();
  });

  it("shows not-a-member when the loaded workspace list omits the requested workspace", async () => {
    const searchParams = Promise.resolve({
      workspaceId: "22222222-2222-4222-8222-222222222222",
    });

    await act(async () => {
      renderWithQuery(
        <Suspense fallback={<div>loading</div>}>
          <SettingsPage searchParams={searchParams} />
        </Suspense>,
      );
    });

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Not a member of this workspace");
    expect(screen.queryByText("Loading settings…")).toBeNull();
  });

  it("renders the member roster and invite link from the loaded workspace", async () => {
    membersResult = [
      {
        userId: "99999999-9999-9999-9999-999999999999",
        displayName: "Dev User",
        email: "dev@teammate.local",
        role: "owner",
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

    expect(await screen.findByText("Dev User")).toBeTruthy();
    expect(screen.getByText("dev@teammate.local")).toBeTruthy();
    expect(
      screen.getByRole("table", { name: "Workspace members and their roles" }),
    ).toBeTruthy();
    const invite = screen.getByLabelText("Invite link") as HTMLInputElement;
    expect(invite.value).toContain("/invite/slug");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("restores the previous role and keeps the roster when a role update fails", async () => {
    updateRoleError = new Error("Only owners can change roles");
    membersResult = [
      {
        userId: "22222222-2222-4222-8222-222222222222",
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

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Only owners can change roles");
    await waitFor(() => {
      expect(
        (screen.getByLabelText("Role for Other User") as HTMLSelectElement).value,
      ).toBe("member");
    });
    expect(screen.getByText("Other User")).toBeTruthy();
    expect(updateRoleCalls).toBe(1);
  });
});
