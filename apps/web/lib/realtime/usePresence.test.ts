// @vitest-environment jsdom

import type { CardId } from "@teammate/shared";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";


const upsert = vi.fn(async (_cardId: CardId, _session: string) => {});
const removeChannel = vi.fn();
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
    channel: () => ({
      on: () => ({ subscribe: () => ({ data: "ok", error: null }) }),
      unsubscribe: () => ({ error: null }),
    }),
    removeChannel,
  }),
}));

vi.mock("@/lib/api/sessionClient", () => ({
  createAuthedApiClient: () => ({
    putVoid: vi.fn(async () => {}),
    delete: vi.fn(async () => {}),
    get: vi.fn(async () => []),
    post: vi.fn(async () => ({})),
    patch: vi.fn(async () => ({})),
  }),
}));

vi.mock("@/lib/cards/presenceRepository", () => ({
  createPresenceRepository: () => ({ upsert, delete: vi.fn(async () => {}) }),
  presencePayloadRow: () => null,
  toCardPresence: () => null,
}));

import { pruneEditing, usePresence } from "./usePresence";

const A = "11111111-1111-4111-8111-111111111111" as CardId;
const B = "22222222-2222-4222-8222-222222222222" as CardId;
const C = "33333333-3333-4333-8333-333333333333" as CardId;
const DELETED = "99999999-9999-4999-8999-999999999999" as CardId;

const BOARD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" as Parameters<
  typeof usePresence
>[0]["boardId"];

function setup(cardIds: readonly CardId[] | undefined) {
  return renderHook(
    ({ cardIds: ids }: { cardIds: readonly CardId[] | undefined }) =>
      usePresence({ boardId: BOARD, intervalMs: 1000, cardIds: ids }),
    { initialProps: { cardIds } },
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  upsert.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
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

describe("usePresence presence interval", () => {
  it("ticks against the latest card list after cards change without restarting the interval", async () => {
    const { result, rerender } = setup([A, B]);

    // Populate the session/repo refs, then start editing both cards.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    act(() => {
      result.current.startEditing(A);
      result.current.startEditing(B);
    });

    // Clear the pre-change noise so we only assert post-change behavior.
    upsert.mockClear();

    // A leaves the board; B remains. intervalMs is unchanged, so the interval
    // must NOT restart -- it must still read the current card list.
    rerender({ cardIds: [B] });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });

    const upserted = upsert.mock.calls.map(([cardId]) => cardId);
    expect(upserted.length).toBeGreaterThan(0);
    // The remaining card B is tracked...
    expect(upserted).toContain(B);
    // ...and the removed card A is not re-upserted after the change.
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
    upsert.mockClear();

    // Same single card, new array identity, interval unchanged.
    rerender({ cardIds: [A] });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });

    const upserted = upsert.mock.calls.map(([cardId]) => cardId);
    expect(upserted.length).toBeGreaterThan(0);
    expect(upserted.every((cardId) => cardId === A)).toBe(true);
  });
});
