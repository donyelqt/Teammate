import { describe, expect, it } from "vitest";

import { createWorkspaceRepository } from "./workspaceRepository";
import { fakeApi } from "@/lib/api/fakeApi";

const WORKSPACE_ID = "bbbbbbbb-9999-9999-9999-999999999999";

function wsRow(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: WORKSPACE_ID,
    name: "Local Dev",
    slug: "local-dev",
    role: "owner",
    created_at: "2026-12-16T12:00:00.000Z",
    updated_at: "2026-12-16T12:00:00.000Z",
    ...over,
  };
}

describe("workspace list", () => {
  it("GETs /workspaces and maps flat rows to summaries", async () => {
    const api = fakeApi(() => [wsRow()]);
    const repo = createWorkspaceRepository(api);

    const summaries = await repo.list();

    expect(api.calls[0]!.method).toBe("GET");
    expect(api.calls[0]!.path).toBe("/api/v1/workspaces");
    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.name).toBe("Local Dev");
    expect(summaries[0]?.role).toBe("owner");
  });

  it("returns [] when the API returns no rows", async () => {
    const api = fakeApi(() => []);
    const repo = createWorkspaceRepository(api);

    expect(await repo.list()).toEqual([]);
  });

  it("drops rows whose workspace id is malformed", async () => {
    const api = fakeApi(() => [wsRow({ id: "not-a-uuid" })]);
    const repo = createWorkspaceRepository(api);

    expect(await repo.list()).toEqual([]);
  });
});

describe("workspace create", () => {
  it("POSTs /workspaces with name and slug and returns the owner summary", async () => {
    const api = fakeApi(() => wsRow({ role: "owner" }));
    const repo = createWorkspaceRepository(api);

    const created = await repo.create("Local Dev", "local-dev");

    const call = api.calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.path).toBe("/api/v1/workspaces");
    expect(call.body).toEqual({ name: "Local Dev", slug: "local-dev" });
    expect(created.id).toBe(WORKSPACE_ID);
    expect(created.role).toBe("owner");
  });

  it("rejects a malformed name returned by the API", async () => {
    const api = fakeApi(() => wsRow({ name: 42 }));
    const repo = createWorkspaceRepository(api);

    await expect(repo.create("Local Dev", "local-dev")).rejects.toThrow(
      "Invalid workspace returned from API",
    );
  });

  it("rejects a malformed slug returned by the API", async () => {
    const api = fakeApi(() => wsRow({ slug: "" }));
    const repo = createWorkspaceRepository(api);

    await expect(repo.create("Local Dev", "local-dev")).rejects.toThrow(
      "Invalid workspace returned from API",
    );
  });
});