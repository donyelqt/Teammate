import { describe, expect, it } from "vitest";

import { createWorkspaceRepository } from "./workspaceRepository";

function captureSelect(): { select: string } {
  const captured: { select: string } = { select: "" };

  const client = {
    from: () => ({
      select: (query: string) => {
        captured.select = query;
        return { then: () => undefined };
      },
    }),
  };

  void createWorkspaceRepository(client as never).list().catch(() => undefined);

  return captured;
}

describe("createWorkspaceRepository.list", () => {
  it("embeds workspaces through the foreign key, not a bogus alias", () => {
    const captured = captureSelect();

    // PostgREST reads `alias:resource` as "match this child to a column named
    // after the alias". There is no `workspace_members.id` referencing
    // `workspaces`, so `workspaces:id (...)` returns PGRST200 and the switcher
    // shows "Select workspace" forever.
    expect(captured.select).toContain("workspaces (");
    expect(captured.select).not.toContain("workspaces:id");
  });
});