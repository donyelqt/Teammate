import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { CardId, CommentId, UserId } from "@teammate/shared";
import { isCardId, isCommentId, isUserId } from "@teammate/shared";

import { createCommentRepository } from "./commentRepository";

const CARD_ID = "aaaaaaaa-1111-4111-8111-111111111111";
const CARD_ID_2 = "bbbbbbbb-2222-4222-8222-222222222222";
const COMMENT_ID = "cccccccc-3333-4333-8333-333333333333";
const USER_ID = "dddddddd-4444-4444-8444-444444444444";

function toCardId(raw: string): CardId {
  if (!isCardId(raw)) throw new Error("invalid card id");
  return raw;
}

function toCommentId(raw: string): CommentId {
  if (!isCommentId(raw)) throw new Error("invalid comment id");
  return raw;
}

function toUserId(raw: string): UserId {
  if (!isUserId(raw)) throw new Error("invalid user id");
  return raw;
}

interface Captured {
  inserted?: Record<string, unknown>;
  listedCardIds?: readonly string[];
}

const EXISTING_ROW = {
  id: COMMENT_ID,
  card_id: CARD_ID,
  author_id: USER_ID,
  body: "One comment",
  created_at: "2026-12-16T12:00:00.000Z",
};

function fakeClient(captured: Captured): SupabaseClient {
  const builder = {
    insert: (row: Record<string, unknown>) => {
      captured.inserted = row;
      return {
        select: () => ({
          single: async () => ({
            data: {
              ...row,
              created_at: "2026-12-16T12:00:00.000Z",
            },
            error: null,
          }),
        }),
      };
    },
    select: () => ({
      in: (column: string, values: readonly string[]) => {
        captured.listedCardIds = values;
        return {
          order: async () => ({ data: [], error: null }),
        };
      },
    }),
  };
  return { from: () => builder } as unknown as SupabaseClient;
}

function duplicateInsertClient(): SupabaseClient {
  const builder = {
    insert: () => ({
      select: () => ({
        single: async () => ({
          data: null,
          error: { code: "23505", message: "duplicate key" },
        }),
      }),
    }),
    select: () => ({
      eq: () => ({
        single: async () => ({ data: EXISTING_ROW, error: null }),
      }),
    }),
  };
  return { from: () => builder } as unknown as SupabaseClient;
}

function malformedListClient(): SupabaseClient {
  const builder = {
    select: () => ({
      in: () => ({
        order: async () => ({
          data: [{ ...EXISTING_ROW, body: 42 }],
          error: null,
        }),
      }),
    }),
  };
  return { from: () => builder } as unknown as SupabaseClient;
}

describe("comment create", () => {
  it("inserts the caller-provided id, not a freshly minted one", async () => {
    const captured: Captured = {};
    const repo = createCommentRepository(fakeClient(captured));

    const created = await repo.create({
      id: toCommentId(COMMENT_ID),
      cardId: toCardId(CARD_ID),
      body: "One comment",
      authorId: toUserId(USER_ID),
    });

    expect(captured.inserted?.["id"]).toBe(COMMENT_ID);
    expect(created.id).toBe(COMMENT_ID);
  });

  it("keeps the id the caller supplied when the server echoes the row", async () => {
    const captured: Captured = {};
    const repo = createCommentRepository(fakeClient(captured));

    const created = await repo.create({
      id: toCommentId(COMMENT_ID),
      cardId: toCardId(CARD_ID),
      body: "One comment",
      authorId: toUserId(USER_ID),
    });

    // The optimistic row and the server row must share one identity, or the
    // optimistic row is never replaced and a second copy appears.
    expect(created.id).toBe(captured.inserted?.["id"]);
  });

  it("reads the existing row back when the insert hits a duplicate id", async () => {
    const repo = createCommentRepository(duplicateInsertClient());

    const created = await repo.create({
      id: toCommentId(COMMENT_ID),
      cardId: toCardId(CARD_ID),
      body: "One comment",
      authorId: toUserId(USER_ID),
    });

    // A replayed write must report the row that is already there, not fail.
    expect(created.id).toBe(COMMENT_ID);
    expect(created.body).toBe("One comment");
  });
});

describe("comment list", () => {
  it("asks for every board card in one query", async () => {
    const captured: Captured = {};
    const repo = createCommentRepository(fakeClient(captured));

    await repo.list([toCardId(CARD_ID), toCardId(CARD_ID_2)]);

    expect(captured.listedCardIds).toEqual([CARD_ID, CARD_ID_2]);
  });

  it("sends no query when the board has no cards", async () => {
    const captured: Captured = {};
    const repo = createCommentRepository(fakeClient(captured));

    await repo.list([]);

    expect(captured.listedCardIds).toBeUndefined();
  });

  it("reports a malformed row instead of silently dropping the comment", async () => {
    const repo = createCommentRepository(malformedListClient());

    await expect(repo.list([toCardId(CARD_ID)])).rejects.toThrow(
      "invalid body",
    );
  });
});
