// @vitest-environment jsdom

import type { CardId } from "@teammate/shared";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  removeChannel,
  putVoid,
  removePresenceRow,
  channelHandlers,
  channelCalls,
  subscribeCalls,
  removedChannels,
} = vi.hoisted(() => ({
  removeChannel: vi.fn(),
  putVoid: vi.fn(async (_path: string, _body: unknown) => {}),
  removePresenceRow: vi.fn(async (_path: string) => {}),
  channelHandlers: [] as Array<(payload: unknown) => void>,
  channelCalls: [] as Array<{ name: string; event: string; config: unknown }>,
  subscribeCalls: [] as string[],
  removedChannels: [] as string[],
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getSession: async () => ({
        data: {
          session: {
            access_token: `h.${btoa(
              JSON.stringify({ sub: "11111111-1111-4111-8111-111111111111" }),
            )}.s`,
          },
        },
      }),
    },
    channel: (name: string) => {
      const api = {
        name,
        on: (
          event: string,
          config: unknown,
          handler: (payload: unknown) => void,
        ) => {
          channelCalls.push({ name, event, config });
          channelHandlers.length = 0;
          channelHandlers.push(handler);
          return api;
        },
        subscribe: () => {
          subscribeCalls.push(name);
          return { data: "ok", error: null };
        },
        unsubscribe: () => ({ error: null }),
      };
      return api;
    },
    removeChannel: (channel: { name?: string }) => {
      removedChannels.push(channel?.name ?? String(channel));
      removeChannel(channel);
    },
  }),
}));

vi.mock("@/lib/api/sessionClient", () => ({
  createAuthedApiClient: () => ({
    putVoid,
    delete: removePresenceRow,
    get: vi.fn(async () => []),
    post: vi.fn(async () => ({})),
    patch: vi.fn(async () => ({})),
  }),
}));


import { pruneEditing, usePresence } from "./usePresence";

const A = "11111111-1111-4111-8111-111111111111" as CardId;
const B = "22222222-2222-4222-8222-222222222222" as CardId;
const C = "33333333-3333-4333-8333-333333333333" as CardId;
const DELETED = "99999999-9999-4999-8999-999999999999" as CardId;

const BOARD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" as Parameters<
  typeof usePresence
>[0]["boardId"];

const USER = "22222222-2222-4222-8222-222222222222";
const SESSION = "editor-session-1";

function setup(
  cardIds: readonly CardId[] | undefined,
  opts: { ttlMs?: number; intervalMs?: number } = {},
) {
  return renderHook(
    ({
      cardIds: ids,
      intervalMs,
    }: {
      cardIds: readonly CardId[] | undefined;
      intervalMs: number;
    }) =>
      usePresence({
        boardId: BOARD,
        intervalMs,
        ...(opts.ttlMs === undefined ? {} : { ttlMs: opts.ttlMs }),
        ...(ids === undefined ? {} : { cardIds: ids }),
      }),
    { initialProps: { cardIds, intervalMs: opts.intervalMs ?? 1000 } },
  );
}

function emit(payload: unknown) {
  for (const handler of channelHandlers) handler(payload);
}

function tickedCardIds(): string[] {
  return putVoid.mock.calls.map(([path]) => {
    const match = /\/api\/v1\/presence\/([^/]+)$/.exec(String(path));
    return match?.[1] ?? String(path);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  putVoid.mockClear();
  removePresenceRow.mockClear();
  channelHandlers.length = 0;
  channelCalls.length = 0;
  subscribeCalls.length = 0;
  removedChannels.length = 0;
});

describe("pruneEditing", () => {
  it("keeps an entry for a card still on the board", () => {
    const editing = new Set([A, B]);
    expect(pruneEditing(editing, [A, B])).toEqual(new Set([A, B]));
  });

  it("drops an entry for a card deleted elsewhere", () => {
    expect(pruneEditing(new Set([A, DELETED]), [A])).toEqual(new Set([A]));
  });

  it("drops every entry when the board emptied", () => {
    expect(pruneEditing(new Set([A, B, C]), [])).toEqual(new Set());
  });

  it("keeps tracking when the caller has no card list yet", () => {
    const editing = new Set([A]);
    expect(pruneEditing(editing, undefined)).toBe(editing);
  });

  it("returns a new set so the ref is replaced, not mutated", () => {
    const editing = new Set([A, DELETED]);
    const pruned = pruneEditing(editing, [A]);
    expect(pruned).not.toBe(editing);
    expect(editing.has(DELETED)).toBe(true);
  });
});

describe("usePresence channel subscription", () => {
  it("subscribes to the board's card_presence realtime channel and registers a handler", async () => {
    setup([A]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(channelCalls).toHaveLength(1);
    expect(subscribeCalls).toEqual(["presence:" + BOARD]);

    const firstChannel = channelCalls[0];
    if (!firstChannel) throw new Error("expected one channel registration");
    const { name, event, config } = firstChannel;
    expect(name).toBe("presence:" + BOARD);
    expect(event).toBe("postgres_changes");
    expect(config).toEqual({
      event: "*",
      schema: "public",
      table: "card_presence",
      filter: "board_id=eq." + BOARD,
    });

    expect(channelHandlers).toHaveLength(1);
  });
});

describe("usePresence unmount cleanup", () => {
  it("unsubscribes the channel and deletes the edited session's rows on unmount", async () => {
    const { result, unmount } = setup([A]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    act(() => {
      result.current.startEditing(A);
    });
    expect(removePresenceRow).not.toHaveBeenCalled();

    unmount();

    expect(removedChannels).toEqual(["presence:" + BOARD]);
    expect(removePresenceRow).toHaveBeenCalledTimes(1);
    const deletedPath = removePresenceRow.mock.calls[0]?.[0];
    expect(String(deletedPath)).toMatch(
      new RegExp(`^/api/v1/presence/${A}\\?editor_session=.+$`),
    );
  });
});

describe("usePresence presence TTL pruning", () => {
  it("removes entries older than the TTL cutoff while keeping fresh ones", async () => {
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const STALE = new Date(Date.now() - 60_000).toISOString();

    const { result, unmount } = setup([A, B], { ttlMs: 3000 });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    await act(async () => {
      emit({
        eventType: "INSERT",
        new: {
          card_id: A,
          user_id: USER,
          editor_session: SESSION,
          last_seen: STALE,
        },
      });
    });
    expect(result.current.presenceByCard.has(A)).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3500);
    });
    expect(result.current.presenceByCard.has(A)).toBe(false);

    await act(async () => {
      emit({
        eventType: "INSERT",
        new: {
          card_id: B,
          user_id: USER,
          editor_session: SESSION,
          last_seen: new Date().toISOString(),
        },
      });
    });
    expect(result.current.presenceByCard.has(B)).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3500);
    });
    expect(result.current.presenceByCard.has(B)).toBe(true);

    unmount();
    vi.useRealTimers();
  });

  it("does not prune before the prune interval elapses", async () => {
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const STALE = new Date(Date.now() - 60_000).toISOString();

    const { result, unmount } = setup([A], { ttlMs: 5000 });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    await act(async () => {
      emit({
        eventType: "INSERT",
        new: {
          card_id: A,
          user_id: USER,
          editor_session: SESSION,
          last_seen: STALE,
        },
      });
    });
    expect(result.current.presenceByCard.has(A)).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(result.current.presenceByCard.has(A)).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(result.current.presenceByCard.has(A)).toBe(false);

    unmount();
    vi.useRealTimers();
  });
});

describe("usePresence presenceByCard state", () => {
  it("adds a card's presence when the channel delivers an insert", async () => {
    const { result } = setup([A, B]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(channelHandlers).toHaveLength(1);

    await act(async () => {
      emit({
        eventType: "INSERT",
        new: {
          card_id: A,
          user_id: USER,
          editor_session: SESSION,
          last_seen: new Date().toISOString(),
        },
      });
    });

    const presence = result.current.presenceByCard.get(A);
    expect(presence).toBeDefined();
    expect(presence).toHaveLength(1);
    expect(presence?.[0]).toMatchObject({
      card_id: A,
      user_id: USER,
      editor_session: SESSION,
    });
  });

  it("removes the card's presence when the channel delivers a delete", async () => {
    const { result } = setup([A]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    await act(async () => {
      emit({
        eventType: "INSERT",
        new: {
          card_id: A,
          user_id: USER,
          editor_session: SESSION,
          last_seen: new Date().toISOString(),
        },
      });
    });
    expect(result.current.presenceByCard.get(A)).toBeDefined();

    await act(async () => {
      emit({
        eventType: "DELETE",
        old: {
          card_id: A,
          user_id: USER,
          editor_session: SESSION,
          last_seen: new Date().toISOString(),
        },
      });
    });

    expect(result.current.presenceByCard.get(A)).toBeUndefined();
  });
});

describe("usePresence presence interval", () => {
  it("ticks against the latest card list after cards change without restarting the interval", async () => {
    const { result, rerender } = setup([A, B]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    act(() => {
      result.current.startEditing(A);
      result.current.startEditing(B);
    });

    putVoid.mockClear();

    rerender({ cardIds: [B], intervalMs: 1000 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });

    const upserted = tickedCardIds();
    expect(upserted.length).toBeGreaterThan(0);
    expect(upserted).toContain(B);
    expect(upserted.every((cardId) => cardId === B)).toBe(true);
  });

  it("keeps upserting the current card list when only the list identity changes", async () => {
    const { result, rerender } = setup([A]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    act(() => {
      result.current.startEditing(A);
    });
    putVoid.mockClear();

    rerender({ cardIds: [A], intervalMs: 1000 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });

    const upserted = tickedCardIds();
    expect(upserted.length).toBeGreaterThan(0);
    expect(upserted.every((cardId) => cardId === A)).toBe(true);
  });

  it("restarts the interval when intervalMs changes", async () => {
    const { result, rerender } = setup([A], { intervalMs: 1000 });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    act(() => {
      result.current.startEditing(A);
    });
    putVoid.mockClear();

    rerender({ cardIds: [A], intervalMs: 3000 });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(tickedCardIds().length).toBe(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });
    const upserted = tickedCardIds();
    expect(upserted.length).toBeGreaterThan(0);
    expect(upserted.every((cardId) => cardId === A)).toBe(true);
  });
});