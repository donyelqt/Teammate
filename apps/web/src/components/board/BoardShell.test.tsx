// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { BoardId } from "@teammate/shared";
import { ApiError } from "@/lib/api/client";

const { state, TOKEN } = vi.hoisted(() => ({
  state: {
    handler: (_call: { method: string; path: string; body?: unknown }): unknown => [],
    channelStatus: "closed",
  },
  TOKEN: `x.${Buffer.from(
    JSON.stringify({ sub: "99999999-9999-9999-9999-999999999999" }),
  ).toString("base64url")}.y`,
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => {
    const channel = {
      on: () => channel,
      subscribe: () => channel,
    };
    return {
      auth: {
        getSession: async () => ({
          data: { session: { access_token: TOKEN } },
        }),
      },
      channel: () => channel,
      removeChannel: async () => "ok",
    };
  },
}));

vi.mock("@/lib/api/sessionClient", () => ({
  createAuthedApiClient: () => ({
    get: (path: string) => Promise.resolve(state.handler({ method: "GET", path })),
    post: (path: string, body: unknown) =>
      Promise.resolve(state.handler({ method: "POST", path, body })),
    patch: (path: string, body: unknown) =>
      Promise.resolve(state.handler({ method: "PATCH", path, body })),
    delete: (path: string) =>
      Promise.resolve(state.handler({ method: "DELETE", path })),
    putVoid: (path: string, body: unknown) =>
      Promise.resolve(state.handler({ method: "PUT", path, body })),
  }),
}));

vi.mock("@/lib/realtime/useRealtimeChannel", () => ({
  useRealtimeChannel: () => ({
    status: state.channelStatus,
    error: null,
    lastEvent: null,
    unsubscribe: () => {},
  }),
}));

vi.mock("@/lib/realtime/usePresence", () => ({
  usePresence: () => ({
    presenceByCard: new Map(),
    startEditing: () => {},
    stopEditing: () => {},
  }),
}));

import { BoardShell } from "./BoardShell";

const BOARD_ID = "eeeeeeee-9999-9999-9999-999999999999" as BoardId;
const LIST_ID = "ffffffff-9999-0000-0000-000000000001";
const OTHER_LIST_ID = "ffffffff-9999-0000-0000-000000000002";
const CARD_ID = "aaaaaaaa-1111-4111-8111-111111111111";
const STRAY_LIST_ID = "ffffffff-9999-0000-0000-000000000003";
const STRAY_CARD_ID = "aaaaaaaa-2222-4222-8222-222222222222";
const USER_ID = "99999999-9999-9999-9999-999999999999";

function listRow(id: string, name: string, position: number) {
  return {
    id,
    board_id: BOARD_ID,
    name,
    position,
    wip_limit: null,
    created_at: "2026-12-16T12:00:00.000Z",
    updated_at: "2026-12-16T12:00:00.000Z",
  };
}

function cardRow(id: string, listId: string, title: string, position: number) {
  return {
    id,
    list_id: listId,
    title,
    description: "",
    position,
    assignee_ids: [],
    due_at: null,
    labels: [],
    archived_at: null,
    created_by: USER_ID,
    created_at: "2026-12-16T12:00:00.000Z",
    updated_at: "2026-12-16T12:00:00.000Z",
  };
}

function boardRow() {
  return {
    id: BOARD_ID,
    workspace_id: "bbbbbbbb-9999-9999-9999-999999999999",
    name: "Demo Board",
    position: 0,
    created_by: USER_ID,
    created_at: "2026-12-16T12:00:00.000Z",
    updated_at: "2026-12-16T12:00:00.000Z",
  };
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("BoardShell load", () => {
  it("loads board metadata, lists, and cards in parallel and renders the board", async () => {
    const seen: string[] = [];
    let releaseBoard: () => void = () => {};
    const boardGate = new Promise<void>((resolve) => {
      releaseBoard = resolve;
    });

    state.handler = (call) => {
      seen.push(call.path);
      if (call.path === `/api/v1/boards/${BOARD_ID}`) {
        return boardGate.then(() => boardRow());
      }
      if (call.path === `/api/v1/boards/${BOARD_ID}/lists`) {
        if (seen.includes(`/api/v1/boards/${BOARD_ID}/cards`)) {
          releaseBoard();
        }
        return [
          listRow(OTHER_LIST_ID, "Later", 1),
          listRow(LIST_ID, "Todo", 0),
        ];
      }
      if (call.path === `/api/v1/boards/${BOARD_ID}/cards`) {
        if (seen.includes(`/api/v1/boards/${BOARD_ID}/lists`)) {
          releaseBoard();
        }
        return [
          cardRow(CARD_ID, LIST_ID, "Ship it", 0),
          cardRow(STRAY_CARD_ID, STRAY_LIST_ID, "Stray card", 0),
        ];
      }
      if (call.path === `/api/v1/boards/${BOARD_ID}/comments`) {
        return [];
      }
      return [];
    };

    render(<BoardShell boardId={BOARD_ID} />);

    await waitFor(
      () => {
        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
          "Demo Board",
        );
      },
      { timeout: 5000 },
    );

    const sections = screen.getAllByRole("region");
    expect(sections.map((s) => s.getAttribute("aria-label"))).toEqual([
      "Todo",
      "Later",
    ]);
    expect(screen.getByText("Ship it")).toBeTruthy();
    expect(screen.queryByText("Stray card")).toBeNull();
    expect(screen.getByText("Synced")).toBeTruthy();

    expect(
      seen.filter((path) => path === `/api/v1/boards/${BOARD_ID}/comments`),
    ).toHaveLength(1);
  });

  it("shows the empty state when the board has no lists", async () => {
    state.handler = (call) => {
      if (call.path === `/api/v1/boards/${BOARD_ID}`) return boardRow();
      return [];
    };

    render(<BoardShell boardId={BOARD_ID} />);

    expect(
      await screen.findByText("No lists yet. Add one to get started."),
    ).toBeTruthy();
  });

  it("shows the API error instead of an empty board when the board is not found", async () => {
    state.handler = () => {
      throw new ApiError(404, "Board not found.");
    };

    render(<BoardShell boardId={BOARD_ID} />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("Board not found.");
    expect(screen.queryByText("No lists yet. Add one to get started.")).toBeNull();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("refetches the board when the realtime channel reconnects", async () => {
    let cardFetches = 0;
    state.handler = (call) => {
      if (call.path === `/api/v1/boards/${BOARD_ID}/cards`) {
        cardFetches++;
        return [cardRow(CARD_ID, LIST_ID, "Ship it", 0)];
      }
      if (call.path === `/api/v1/boards/${BOARD_ID}/lists`) {
        return [listRow(LIST_ID, "Todo", 0)];
      }
      if (call.path === `/api/v1/boards/${BOARD_ID}`) return boardRow();
      if (call.path === `/api/v1/boards/${BOARD_ID}/comments`) return [];
      return [];
    };

    const { rerender } = render(<BoardShell boardId={BOARD_ID} />);
    await waitFor(() => expect(screen.getByText("Ship it")).toBeTruthy());
    expect(cardFetches).toBe(1);

    state.channelStatus = "error";
    rerender(<BoardShell boardId={BOARD_ID} />);
    state.channelStatus = "subscribed";
    rerender(<BoardShell boardId={BOARD_ID} />);

    await waitFor(() => expect(cardFetches).toBe(2), { timeout: 5000 });
  });
});

describe("BoardShell save base", () => {
  it("sends the card version as the base when the inline title is saved", async () => {
    const patches: unknown[] = [];
    state.handler = (call) => {
      if (call.path === `/api/v1/boards/${BOARD_ID}`) return boardRow();
      if (call.path === `/api/v1/boards/${BOARD_ID}/lists`) {
        return [listRow(LIST_ID, "Todo", 0)];
      }
      if (call.path === `/api/v1/boards/${BOARD_ID}/cards`) {
        return [cardRow(CARD_ID, LIST_ID, "Ship it", 0)];
      }
      if (call.path === `/api/v1/boards/${BOARD_ID}/comments`) return [];
      if (call.method === "PATCH") {
        patches.push(call.body);
        return cardRow(CARD_ID, LIST_ID, "Renamed", 0);
      }
      return [];
    };

    render(<BoardShell boardId={BOARD_ID} />);
    await waitFor(() => expect(screen.getByText("Ship it")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Ship it" }));
    const input = await screen.findByDisplayValue("Ship it");
    fireEvent.change(input, { target: { value: "Renamed" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toEqual({
      title: "Renamed",
      base_updated_at: "2026-12-16T12:00:00.000Z",
    });
  });
});

describe("BoardShell offline queue", () => {
  it("persists a failed create under the user and board scope", async () => {
    state.handler = (call) => {
      if (call.path === `/api/v1/boards/${BOARD_ID}`) return boardRow();
      if (call.path === `/api/v1/boards/${BOARD_ID}/lists`) {
        return [listRow(LIST_ID, "Todo", 0)];
      }
      if (call.method === "POST" && call.path.endsWith("/cards")) {
        throw new TypeError("Failed to fetch");
      }
      if (call.path === `/api/v1/boards/${BOARD_ID}/cards`) {
        return [];
      }
      if (call.path === `/api/v1/boards/${BOARD_ID}/comments`) return [];
      return [];
    };

    render(<BoardShell boardId={BOARD_ID} />);
    await screen.findByText("Todo");
    fireEvent.click(screen.getByRole("button", { name: /add a card/i }));
    const input = await screen.findByPlaceholderText("Enter a card title…");
    fireEvent.change(input, { target: { value: "Offline card" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await screen.findByText("Offline. Card will sync when you're back.");
    const key = `offline-card-queue:${USER_ID}:${BOARD_ID}`;
    const stored = JSON.parse(window.localStorage.getItem(key) ?? "[]") as unknown[];
    expect(stored).toHaveLength(1);
  });

  it("does not duplicate a persisted pending write when the channel reconnects", async () => {
    let cardFetches = 0;
    state.handler = (call) => {
      if (call.path === `/api/v1/boards/${BOARD_ID}`) return boardRow();
      if (call.path === `/api/v1/boards/${BOARD_ID}/lists`) {
        return [listRow(LIST_ID, "Todo", 0)];
      }
      if (call.path === `/api/v1/boards/${BOARD_ID}/cards`) {
        cardFetches += 1;
        return [];
      }
      if (call.method === "POST" && call.path.endsWith("/cards")) {
        throw new TypeError("Failed to fetch");
      }
      if (call.path === `/api/v1/boards/${BOARD_ID}/comments`) return [];
      return [];
    };

    const { rerender } = render(<BoardShell boardId={BOARD_ID} />);
    await screen.findByText("Todo");
    fireEvent.click(screen.getByRole("button", { name: /add a card/i }));
    const input = await screen.findByPlaceholderText("Enter a card title…");
    fireEvent.change(input, { target: { value: "Offline card" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await screen.findByText("Offline. Card will sync when you're back.");
    expect(cardFetches).toBe(1);

    state.channelStatus = "error";
    rerender(<BoardShell boardId={BOARD_ID} />);
    state.channelStatus = "subscribed";
    rerender(<BoardShell boardId={BOARD_ID} />);

    await waitFor(() => expect(cardFetches).toBe(2), { timeout: 5000 });
    const key = `offline-card-queue:${USER_ID}:${BOARD_ID}`;
    const stored = JSON.parse(window.localStorage.getItem(key) ?? "[]") as unknown[];
    expect(stored).toHaveLength(1);
  });
});
