// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: unknown }) => (
    <a href={href}>{children as never}</a>
  ),
}));

vi.mock("@/components/board/BoardShell", () => ({
  BoardShell: ({ boardId }: { boardId: string }) => (
    <div data-testid="board-shell">{boardId}</div>
  ),
}));

import BoardPage from "./page";

afterEach(cleanup);

async function renderPage(id: string) {
  await act(async () => {
    render(
      <Suspense fallback={null}>
        <BoardPage params={Promise.resolve({ id })} />
      </Suspense>,
    );
  });
  await waitFor(() => {
    expect(
      screen.getByTestId("board-shell") ?? screen.getByRole("alert"),
    ).toBeTruthy();
  });
}

describe("board route", () => {
  it("renders the board for a valid board id", async () => {
    await renderPage("aaaaaaaa-1111-4111-8111-111111111111");

    expect(screen.getByTestId("board-shell").textContent).toBe(
      "aaaaaaaa-1111-4111-8111-111111111111",
    );
  });

  it("refuses a board id that is not a UUID", async () => {
    await act(async () => {
      render(
        <Suspense fallback={null}>
          <BoardPage params={Promise.resolve({ id: "not-a-uuid" })} />
        </Suspense>,
      );
    });

    await waitFor(() =>
      expect(
        screen.getByRole("alert").textContent,
      ).toMatch(/not valid/i),
    );
    expect(screen.queryByTestId("board-shell")).toBeNull();
  });

  it("refuses an empty board id", async () => {
    await act(async () => {
      render(
        <Suspense fallback={null}>
          <BoardPage params={Promise.resolve({ id: "" })} />
        </Suspense>,
      );
    });

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.queryByTestId("board-shell")).toBeNull();
  });
});