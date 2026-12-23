import { describe, expect, it } from "vitest";

import type { BoardId, WorkspaceId } from "@teammate/shared";

import { createBoardRepository } from "./boardRepository";
import { fakeApi } from "@/lib/api/fakeApi";

const BOARD_ID = "eeeeeeee-9999-9999-9999-999999999999" as BoardId;
const OTHER_BOARD_ID = "eeeeeeee-8888-4888-8888-888888888888" as BoardId;
const WORKSPACE_ID = "bbbbbbbb-9999-9999-9999-999999999999" as WorkspaceId;

function boardRow(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: BOARD_ID,
    workspace_id: WORKSPACE_ID,
    name: "Demo Board",
    position: 0,
    created_by: "99999999-9999-9999-9999-999999999999",
    created_at: "2026-12-16T12:00:00.000Z",
    updated_at: "2026-12-16T12:00:00.000Z",
    ...over,
  };
}

describe("board listAll", () => {
  it("GETs /boards and maps rows with their workspace", async () => {
    const api = fakeApi(() => [
      boardRow(),
      boardRow({ id: OTHER_BOARD_ID, name: "Second", workspace_id: WORKSPACE_ID }),
    ]);
    const repo = createBoardRepository(api);

    const boards = await repo.listAll();

    expect(api.calls[0]!.method).toBe("GET");
    expect(api.calls[0]!.path).toBe("/api/v1/boards");
    expect(boards).toEqual([
      { id: BOARD_ID, name: "Demo Board", workspaceId: WORKSPACE_ID },
      { id: OTHER_BOARD_ID, name: "Second", workspaceId: WORKSPACE_ID },
    ]);
  });

  it("drops rows with a malformed board id or empty name", async () => {
    const api = fakeApi(() => [
      boardRow({ id: "not-a-board" }),
      boardRow({ name: "" }),
      boardRow(),
    ]);
    const repo = createBoardRepository(api);

    const boards = await repo.listAll();

    expect(boards).toEqual([
      { id: BOARD_ID, name: "Demo Board", workspaceId: WORKSPACE_ID },
    ]);
  });

  it("keeps a board whose workspace id is malformed out of workspace groups", async () => {
    const api = fakeApi(() => [boardRow({ workspace_id: "not-a-workspace" })]);
    const repo = createBoardRepository(api);

    const boards = await repo.listAll();

    expect(boards).toEqual([{ id: BOARD_ID, name: "Demo Board", workspaceId: null }]);
  });
});
