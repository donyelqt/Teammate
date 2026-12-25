// @vitest-environment jsdom
import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
 import { afterEach, describe, expect, it, vi } from "vitest";

import type { BoardId, WorkspaceId } from "@teammate/shared";

const { state, EMAIL } = vi.hoisted(() => ({
  state: {
    handler: (_path: string): unknown => [],
    paths: [] as string[],
  },
  EMAIL: "dev@teammate.local",
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/board/eeeeeeee-9999-9999-9999-999999999999",
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getSession: async () => ({
        data: { session: { user: { email: EMAIL }, access_token: "token" } },
      }),
      signOut: async () => ({ error: null }),
    },
  }),
}));

vi.mock("@/lib/api/sessionClient", () => ({
  createAuthedApiClient: () => ({
    get: async (path: string) => {
      state.paths.push(path);
      return state.handler(path);
    },
  }),
}));

import WorkspaceSwitcherClient from "./WorkspaceSwitcherClient";

const WS_ONE = "bbbbbbbb-9999-9999-9999-999999999999" as WorkspaceId;
const WS_TWO = "bbbbbbbb-8888-4888-8888-888888888888" as WorkspaceId;
const BOARD_ONE = "eeeeeeee-9999-9999-9999-999999999999" as BoardId;
const BOARD_TWO = "eeeeeeee-8888-4888-8888-888888888888" as BoardId;

function workspaceRow(id: string, name: string, slug: string, role: string) {
  return {
    id,
    name,
    slug,
    role,
    created_at: "2026-12-16T12:00:00.000Z",
    updated_at: "2026-12-16T12:00:00.000Z",
  };
}

function boardRow(id: string, workspaceId: string, name: string) {
  return {
    id,
    workspace_id: workspaceId,
    name,
    position: 0,
    created_by: "99999999-9999-9999-9999-999999999999",
    created_at: "2026-12-16T12:00:00.000Z",
    updated_at: "2026-12-16T12:00:00.000Z",
  };
}

afterEach(() => {
  cleanup();
  state.paths = [];
});

function renderWithQuery(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

describe("WorkspaceSwitcherClient", () => {
  it("clears offline queues on sign out", async () => {
    localStorage.setItem("offline-card-queue", "[]");
    localStorage.setItem("offline-card-queue:user:board", "[]");
    state.handler = () => [];

    renderWithQuery(<WorkspaceSwitcherClient />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() => {
      expect(localStorage.getItem("offline-card-queue")).toBeNull();
    });
    expect(localStorage.getItem("offline-card-queue:user:board")).toBeNull();
  });

  it("loads workspaces and boards in parallel and groups boards under the selected workspace", async () => {
    let releaseGate = () => {};
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    const seen = new Set<string>();

    state.handler = (path) => {
      seen.add(path);
      if (seen.has("/api/v1/workspaces") && seen.has("/api/v1/boards")) {
        releaseGate();
      }
      if (path === "/api/v1/workspaces") {
        return gate.then(() => [
          workspaceRow(WS_ONE, "Local Dev", "local-dev", "owner"),
          workspaceRow(WS_TWO, "Second Space", "second-space", "member"),
        ]);
      }
      if (path === "/api/v1/boards") {
        return gate.then(() => [
          boardRow(BOARD_ONE, WS_ONE, "Demo Board"),
          boardRow(BOARD_TWO, WS_TWO, "Other Board"),
        ]);
      }
      return [];
    };

    renderWithQuery(<WorkspaceSwitcherClient />);

    const nav = await screen.findByRole("navigation", { name: "Boards" }, { timeout: 2000 });
    const demoLink = screen.getByRole("link", { name: "Demo Board" });
    expect(nav.contains(demoLink)).toBe(true);
    expect(demoLink.getAttribute("href")).toBe(`/board/${BOARD_ONE}`);
    expect(demoLink.getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("link", { name: "Other Board" })).toBeNull();

    expect(
      screen.getByRole("button", { name: "Local Dev" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen.getByRole("button", { name: "Second Space" }).getAttribute("aria-pressed"),
    ).toBe("false");

    const signOut = screen.getByRole("button", { name: "Sign out" });
    expect(signOut.getAttribute("title")).toBe(EMAIL);
    expect(screen.getByText("DE")).toBeTruthy();

    expect(state.paths.filter((p) => p === "/api/v1/workspaces")).toHaveLength(1);
    expect(state.paths.filter((p) => p === "/api/v1/boards")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Second Space" }));

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Other Board" })).toBeTruthy();
    });
    expect(screen.queryByRole("link", { name: "Demo Board" })).toBeNull();
  });
});
