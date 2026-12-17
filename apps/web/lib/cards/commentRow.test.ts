import { describe, expect, it } from "vitest";

import { parseCommentIdentity, parseCommentRow } from "./commentRow";

const VALID = {
  id: "cccccccc-3333-4333-8333-333333333333",
  card_id: "aaaaaaaa-1111-4111-8111-111111111111",
  author_id: "dddddddd-4444-4444-8444-444444444444",
  body: "One comment",
  created_at: "2026-12-16T12:00:00.000Z",
};

describe("parseCommentRow", () => {
  it("keeps a valid row", () => {
    expect(parseCommentRow(VALID, "strict")).toEqual(VALID);
  });

  it("throws on a malformed row in strict mode", () => {
    expect(() => parseCommentRow({ ...VALID, body: 42 }, "strict")).toThrow(
      "invalid body",
    );
    expect(() => parseCommentRow({ ...VALID, id: "nope" }, "strict")).toThrow(
      "invalid comment id",
    );
  });

  it("drops a malformed row in lenient mode", () => {
    expect(parseCommentRow({ ...VALID, body: 42 }, "lenient")).toBeNull();
    expect(parseCommentRow(null, "lenient")).toBeNull();
  });
});

describe("parseCommentIdentity", () => {
  it("reads the comment id and card id from a delete payload", () => {
    expect(
      parseCommentIdentity({ id: VALID.id, card_id: VALID.card_id }),
    ).toEqual({
      commentId: VALID.id,
      cardId: VALID.card_id,
    });
  });

  it("drops a payload with an unusable id", () => {
    expect(parseCommentIdentity({ id: "nope", card_id: VALID.card_id })).toBeNull();
    expect(parseCommentIdentity({ id: VALID.id })).toBeNull();
    expect(parseCommentIdentity(undefined)).toBeNull();
  });
});
