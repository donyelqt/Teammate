import { describe, expect, it } from "vitest";
import type { CardId, CommentId, UserId } from "@teammate/shared";
import { isCardId, isCommentId, isUserId } from "@teammate/shared";

import {
  commentReducer,
  commentsFor,
  createCommentState,
  type CardComment,
} from "./commentReducer";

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

const CARD_A = toCardId("aaaaaaaa-1111-4111-8111-111111111111");
const CARD_B = toCardId("bbbbbbbb-2222-4222-8222-222222222222");
const COMMENT_1 = toCommentId("cccccccc-3333-4333-8333-333333333333");
const COMMENT_2 = toCommentId("dddddddd-4444-4444-8444-444444444444");
const USER = toUserId("eeeeeeee-5555-4555-8555-555555555555");

function comment(
  overrides: Partial<CardComment> = {},
): CardComment {
  return {
    id: COMMENT_1,
    card_id: CARD_A,
    author_id: USER,
    body: "First body",
    created_at: "2026-12-16T12:00:00.000Z",
    ...overrides,
  };
}

describe("commentReducer hydrate", () => {
  it("loads the comments that belong to each board card", () => {
    const state = commentReducer(createCommentState(), {
      type: "hydrate",
      cardIds: [CARD_A, CARD_B],
      comments: [comment()],
    });

    expect(commentsFor(state, CARD_A)).toHaveLength(1);
    expect(commentsFor(state, CARD_A)[0]?.body).toBe("First body");
  });

  it("shows an empty list for a board card that has no comments", () => {
    const state = commentReducer(createCommentState(), {
      type: "hydrate",
      cardIds: [CARD_A, CARD_B],
      comments: [comment()],
    });

    expect(commentsFor(state, CARD_B)).toEqual([]);
  });

  it("drops comments that were loaded for a card before the reload", () => {
    const loaded = commentReducer(createCommentState(), {
      type: "hydrate",
      cardIds: [CARD_A],
      comments: [comment()],
    });

    const reloaded = commentReducer(loaded, {
      type: "hydrate",
      cardIds: [CARD_A],
      comments: [],
    });

    expect(commentsFor(reloaded, CARD_A)).toEqual([]);
  });

  it("keeps a comment that was written while the load was in flight", () => {
    const written = commentReducer(createCommentState(), {
      type: "upsert",
      comment: comment({ id: COMMENT_2, body: "Written during load" }),
    });

    // The load answered before the write reached the server, so its snapshot
    // does not carry the new comment.
    const loaded = commentReducer(written, {
      type: "hydrate",
      cardIds: [CARD_A],
      comments: [comment()],
    });

    expect(commentsFor(loaded, CARD_A).map((c) => c.body)).toContain(
      "Written during load",
    );
  });

  it("keeps a comment that arrived over realtime while the load was in flight", () => {
    const arrived = commentReducer(createCommentState(), {
      type: "upsert",
      comment: comment({ id: COMMENT_2, body: "Arrived over realtime" }),
    });

    const loaded = commentReducer(arrived, {
      type: "hydrate",
      cardIds: [CARD_A],
      comments: [comment()],
    });

    expect(commentsFor(loaded, CARD_A).map((c) => c.body)).toContain(
      "Arrived over realtime",
    );
  });

  it("drops a comment the server no longer has", () => {
    const loaded = commentReducer(createCommentState(), {
      type: "hydrate",
      cardIds: [CARD_A],
      comments: [comment()],
    });

    const reloaded = commentReducer(loaded, {
      type: "hydrate",
      cardIds: [CARD_A],
      comments: [],
    });

    expect(commentsFor(reloaded, CARD_A)).toEqual([]);
  });

  it("keeps a comment that no snapshot has confirmed yet", () => {
    // The first snapshot already lacks the comment, so the server never had
    // it for this client.
    const loaded = commentReducer(createCommentState(), {
      type: "hydrate",
      cardIds: [CARD_A],
      comments: [],
    });

    const received = commentReducer(loaded, {
      type: "upsert",
      comment: comment(),
    });

    const reloaded = commentReducer(received, {
      type: "hydrate",
      cardIds: [CARD_A],
      comments: [],
    });

    // No snapshot has confirmed the row, so a snapshot that omits it may be
    // older than the row. Dropping it would lose a comment the user can see.
    expect(commentsFor(reloaded, CARD_A)).toHaveLength(1);
  });

  it("keeps a comment written by another client that this client has not seen", () => {
    const loaded = commentReducer(createCommentState(), {
      type: "hydrate",
      cardIds: [CARD_A],
      comments: [comment()],
    });

    const received = commentReducer(loaded, {
      type: "upsert",
      comment: comment({
        id: COMMENT_2,
        body: "From another client",
        created_at: "2026-12-16T12:00:02.000Z",
      }),
    });

    // A snapshot older than the new row still lists the old row but not the
    // new one, so the new row must stay.
    const stale = commentReducer(received, {
      type: "hydrate",
      cardIds: [CARD_A],
      comments: [comment()],
    });

    expect(stale.byCard.get(CARD_A)?.map((c) => c.body)).toContain(
      "From another client",
    );
  });
});

describe("commentReducer upsert", () => {
  it("shows a comment the moment it is written", () => {
    const state = commentReducer(createCommentState(), {
      type: "upsert",
      comment: comment(),
    });

    expect(commentsFor(state, CARD_A)).toHaveLength(1);
  });

  it("keeps one row when the server echoes the comment that was just written", () => {
    const optimistic = commentReducer(createCommentState(), {
      type: "upsert",
      comment: comment(),
    });

    const echoed = commentReducer(optimistic, {
      type: "upsert",
      comment: comment({
        body: "First body",
        created_at: "2026-12-16T12:00:01.000Z",
      }),
    });

    expect(commentsFor(echoed, CARD_A)).toHaveLength(1);
  });

  it("keeps one row when the same comment arrives twice", () => {
    const first = commentReducer(createCommentState(), {
      type: "upsert",
      comment: comment(),
    });
    const second = commentReducer(first, {
      type: "upsert",
      comment: comment(),
    });

    expect(commentsFor(second, CARD_A)).toHaveLength(1);
  });

  it("appends a comment written by somebody else", () => {
    const mine = commentReducer(createCommentState(), {
      type: "upsert",
      comment: comment(),
    });

    const theirs = commentReducer(mine, {
      type: "upsert",
      comment: comment({
        id: COMMENT_2,
        body: "Their body",
        created_at: "2026-12-16T12:00:02.000Z",
      }),
    });

    expect(commentsFor(theirs, CARD_A).map((c) => c.body)).toEqual([
      "First body",
      "Their body",
    ]);
  });

  it("orders comments by the time they were written", () => {
    const later = commentReducer(createCommentState(), {
      type: "upsert",
      comment: comment({ created_at: "2026-12-16T12:00:05.000Z" }),
    });

    const both = commentReducer(later, {
      type: "upsert",
      comment: comment({
        id: COMMENT_2,
        created_at: "2026-12-16T12:00:01.000Z",
      }),
    });

    expect(commentsFor(both, CARD_A).map((c) => c.created_at)).toEqual([
      "2026-12-16T12:00:01.000Z",
      "2026-12-16T12:00:05.000Z",
    ]);
  });

  it("keeps comments on the card they belong to", () => {
    const state = commentReducer(createCommentState(), {
      type: "upsert",
      comment: comment(),
    });

    expect(commentsFor(state, CARD_B)).toEqual([]);
  });
});

describe("commentReducer remove", () => {
  it("drops the deleted comment and keeps the others", () => {
    const state = commentReducer(createCommentState(), {
      type: "upsert",
      comment: comment(),
    });
    const withSecond = commentReducer(state, {
      type: "upsert",
      comment: comment({
        id: COMMENT_2,
        body: "Their body",
        created_at: "2026-12-16T12:00:02.000Z",
      }),
    });

    const removed = commentReducer(withSecond, {
      type: "remove",
      cardId: CARD_A,
      commentId: COMMENT_1,
    });

    expect(commentsFor(removed, CARD_A).map((c) => c.body)).toEqual([
      "Their body",
    ]);
  });

  it("leaves the other cards alone", () => {
    const state = commentReducer(createCommentState(), {
      type: "upsert",
      comment: comment(),
    });

    const removed = commentReducer(state, {
      type: "remove",
      cardId: CARD_B,
      commentId: COMMENT_1,
    });

    expect(commentsFor(removed, CARD_A)).toHaveLength(1);
  });
});
