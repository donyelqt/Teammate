// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { BoardHeader } from "./BoardHeader";

afterEach(cleanup);

function renderBoardHeader(props: {
  boardName?: string;
  pending?: boolean;
  workspaceId?: string | null;
  boardId?: string;
}) {
  return render(
    <BoardHeader
      boardName={props.boardName ?? "Board One"}
      pending={props.pending ?? false}
      workspaceId={props.workspaceId === undefined ? "ws-1" : props.workspaceId}
      boardId={props.boardId ?? "board-1"}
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
    renderBoardHeader({ workspaceId: "ws-9", boardId: "board-42" });
    const expectedHref = "/board/settings?workspaceId=ws-9&boardId=board-42";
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
