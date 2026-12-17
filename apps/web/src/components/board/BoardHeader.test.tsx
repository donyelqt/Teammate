// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  isBoardId,
  isWorkspaceId,
  type BoardId,
  type WorkspaceId,
} from "@teammate/shared";

import { BoardHeader } from "./BoardHeader";

afterEach(cleanup);

const WORKSPACE_ID = "aaaaaaaa-1111-4111-8111-111111111111";
const OTHER_WORKSPACE_ID = "bbbbbbbb-2222-4222-8222-222222222222";
const BOARD_ID = "cccccccc-3333-4333-8333-333333333333";
const OTHER_BOARD_ID = "dddddddd-4444-4444-8444-444444444444";

function toWorkspaceId(raw: string): WorkspaceId {
  if (!isWorkspaceId(raw)) throw new Error("invalid workspace id");
  return raw;
}

function toBoardId(raw: string): BoardId {
  if (!isBoardId(raw)) throw new Error("invalid board id");
  return raw;
}

function renderBoardHeader(props: {
  boardName?: string;
  pending?: boolean;
  workspaceId?: WorkspaceId | null;
  boardId?: BoardId;
}) {
  return render(
    <BoardHeader
      boardName={props.boardName ?? "Board One"}
      pending={props.pending ?? false}
      workspaceId={
        props.workspaceId === undefined
          ? toWorkspaceId(WORKSPACE_ID)
          : props.workspaceId
      }
      boardId={props.boardId ?? toBoardId(BOARD_ID)}
    />,
  );
}

describe("BoardHeader", () => {
  it("renders the board name in an h1", () => {
    renderBoardHeader({ boardName: "Launch Plan" });
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("Launch Plan");
  });

  it("shows Saving… when pending and Synced when not pending", () => {
    const { unmount } = renderBoardHeader({ pending: true });
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Saving…");
    unmount();

    renderBoardHeader({ pending: false });
    expect(screen.getByRole("status").textContent).toContain("Synced");
  });

  it("renders Members and Settings links pointing at the settings route", () => {
    renderBoardHeader({
      workspaceId: toWorkspaceId(OTHER_WORKSPACE_ID),
      boardId: toBoardId(OTHER_BOARD_ID),
    });
    const expectedHref = `/board/settings?workspaceId=${OTHER_WORKSPACE_ID}&boardId=${OTHER_BOARD_ID}`;
    expect(screen.getByText("Members").closest("a")?.getAttribute("href")).toBe(expectedHref);
    expect(screen.getByText("Settings").closest("a")?.getAttribute("href")).toBe(expectedHref);
  });

  it("renders no nav links when workspaceId is null", () => {
    renderBoardHeader({ workspaceId: null });
    expect(screen.queryByText("Members")).toBeNull();
    expect(screen.queryByText("Settings")).toBeNull();
    expect(screen.getByRole("navigation").querySelectorAll("a")).toHaveLength(0);
  });
});
