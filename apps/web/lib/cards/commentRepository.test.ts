import { describe, expect, it } from "vitest";
import type { BoardId, CardId, CommentId, UserId } from "@teammate/shared";

import { createCommentRepository } from "./commentRepository";
import { fakeApi } from "@/lib/api/fakeApi";

const BOARD_ID = "eeeeeeee-9999-9999-9999-999999999999" as BoardId;
const CARD_ID = "aaaaaaaa-1111-4111-8111-111111111111" as CardId;
const COMMENT_ID = "cccccccc-3333-4333-8333-333333333333" as CommentId;
const USER_ID = "dddddddd-4444-4444-8444-444444444444" as UserId;

const EXISTING_ROW = {
  id: COMMENT_ID,
  card_id: CARD_ID,
  author_id: USER_ID,
  body: "One comment",
  created_at: "2026-12-16T12:00:00.000Z",
  updated_at: "2026-12-16T12:00:00.000Z",
};

function commentRow(
  over: Record<string, unknown> = {},
): Record<string, unknown> {
  return { ...EXISTING_ROW, ...over };
}

describe("comment create", () => {
  it("POSTs the body to the card's comment endpoint and returns the created comment", async () => {
    const api = fakeApi(() => commentRow());
    const repo = createCommentRepository(api);

    const created = await repo.create({
      id: COMMENT_ID,
      cardId: CARD_ID,
      body: "One comment",
      authorId: USER_ID,
    });

    const call = api.calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.path).toBe(`/api/v1/cards/${CARD_ID}/comments`);
    expect(call.body).toMatchObject({ id: COMMENT_ID, body: "One comment" });
    expect(created.id).toBe(COMMENT_ID);
    expect(created.body).toBe("One comment");
  });
});

describe("comment list", () => {
  it("GETs the single card's comments", async () => {
    const api = fakeApi(() => [commentRow()]);
    const repo = createCommentRepository(api);

    const comments = await repo.list(CARD_ID);

    expect(api.calls[0]!.method).toBe("GET");
    expect(api.calls[0]!.path).toBe(`/api/v1/cards/${CARD_ID}/comments`);
    expect(comments).toHaveLength(1);
    expect(comments[0]?.id).toBe(COMMENT_ID);
  });

  it("GETs the board's comments in one request", async () => {
    const api = fakeApi(() => [commentRow()]);
    const repo = createCommentRepository(api);

    const comments = await repo.listForBoard(BOARD_ID);

    expect(api.calls[0]!.method).toBe("GET");
    expect(api.calls[0]!.path).toBe(`/api/v1/boards/${BOARD_ID}/comments`);
    expect(comments).toHaveLength(1);
    expect(comments[0]?.id).toBe(COMMENT_ID);
  });
});

describe("comment delete", () => {
  it("DELETEs /comments/{id}", async () => {
    const api = fakeApi(() => ({}));
    const repo = createCommentRepository(api);

    await repo.delete(COMMENT_ID);

    expect(api.calls[0]!.method).toBe("DELETE");
    expect(api.calls[0]!.path).toBe(`/api/v1/comments/${COMMENT_ID}`);
  });
});

describe("comment row boundary", () => {
  it("reports a malformed row instead of silently dropping the comment", async () => {
    const api = fakeApi(() => [{ ...EXISTING_ROW, body: 42 }]);
    const repo = createCommentRepository(api);

    await expect(repo.list(CARD_ID)).rejects.toThrow("invalid body");
  });
});
