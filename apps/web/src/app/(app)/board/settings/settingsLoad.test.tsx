// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

let listCalls = 0;

vi.mock("@/lib/workspaces/memberRepository", () => ({
  createMemberRepository: () => ({
    list: async () => {
      listCalls += 1;
      return [];
    },
    updateRole: async () => {},
    regenerateSlug: async () => "slug",
  }),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { slug: "slug" }, error: null }),
        }),
      }),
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

vi.mock("@/lib/auth/workspace", () => ({
  resolveMembership: async () => ({
    membership: { role: "owner", userId: "u1" },
  }),
}));

import SettingsPage from "./page";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";

describe("SettingsPage load", () => {
  afterEach(() => {
    cleanup();
    listCalls = 0;
  });

  it("loads the workspace once and does not refetch on every render", async () => {
    const searchParams = Promise.resolve({ workspaceId: WORKSPACE_ID });

    await act(async () => {
      render(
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
      render(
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
      render(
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
});
