import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { createWorkspaceRepository } from "./workspaceRepository";

const WORKSPACE_ID = "bbbbbbbb-9999-9999-9999-999999999999";

function fakeClient(result: { data: unknown; error: unknown }): SupabaseClient {
  const builder = {
    select: () => Promise.resolve(result),
  };
  return { from: () => builder } as unknown as SupabaseClient;
}

describe("workspace list", () => {
  it("reads a many-to-one embed returned as an object", async () => {
    const repo = createWorkspaceRepository(
      fakeClient({
        data: [
          {
            role: "owner",
            workspaces: { id: WORKSPACE_ID, name: "Local Dev", slug: "local-dev" },
          },
        ],
        error: null,
      }),
    );

    const summaries = await repo.list();

    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.name).toBe("Local Dev");
    expect(summaries[0]?.role).toBe("owner");
  });

  it("still reads an embed returned as an array", async () => {
    const repo = createWorkspaceRepository(
      fakeClient({
        data: [
          {
            role: "member",
            workspaces: [{ id: WORKSPACE_ID, name: "Local Dev", slug: "local-dev" }],
          },
        ],
        error: null,
      }),
    );

    const summaries = await repo.list();

    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.name).toBe("Local Dev");
  });

  it("returns an empty list on query error", async () => {
    const repo = createWorkspaceRepository(
      fakeClient({ data: null, error: { message: "boom" } }),
    );

    expect(await repo.list()).toEqual([]);
  });

  it("drops rows whose workspace id is malformed", async () => {
    const repo = createWorkspaceRepository(
      fakeClient({
        data: [
          {
            role: "owner",
            workspaces: { id: "not-a-uuid", name: "Broken", slug: "broken" },
          },
        ],
        error: null,
      }),
    );

    expect(await repo.list()).toEqual([]);
  });
});
