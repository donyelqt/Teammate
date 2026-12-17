import type { CardId, CommentId, UserId } from "@teammate/shared";
import { isCardId, isCommentId, isUserId } from "@teammate/shared";
import type { CardComment } from "./commentReducer";

/**
 * The comments table row and the realtime carry the same columns, so both
 * boundaries parse with one set of field guards.
 *
 * "strict" is the repository boundary: a malformed row is a caller-visible
 * error and throws. "lenient" is the realtime boundary: a malformed row is
 * dropped from the event stream and returns null.
 */
export function parseCommentRow(
  row: unknown,
  mode: "strict" | "lenient",
): CardComment | null {
  if (!row || typeof row !== "object") {
    return fail(mode, "invalid comment row");
  }
  const r = row as Record<string, unknown>;
  if (!isCommentId(r["id"])) return fail(mode, "invalid comment id");
  if (!isCardId(r["card_id"])) return fail(mode, "invalid card id");
  if (!isUserId(r["author_id"])) return fail(mode, "invalid author id");
  if (typeof r["body"] !== "string") return fail(mode, "invalid body");
  if (typeof r["created_at"] !== "string") {
    return fail(mode, "invalid created_at");
  }
  return {
    id: r["id"] as CommentId,
    card_id: r["card_id"] as CardId,
    author_id: r["author_id"] as UserId,
    body: r["body"] as string,
    created_at: r["created_at"] as string,
  };
}

function fail(mode: "strict" | "lenient", message: string): null {
  if (mode === "strict") throw new Error(message);
  return null;
}

/**
 * The strict face, for the repository boundary. Throws on a malformed row
 * and returns a CardComment, so callers never handle null.
 */
export function strictParseCommentRow(row: unknown): CardComment {
  const comment = parseCommentRow(row, "strict");
  if (comment === null) throw new Error("unreachable strict parse");
  return comment;
}

/**
 * A realtime delete carries only the replica identity columns, so the body
 * and author are not part of the payload. The delete path needs the comment
 * id and the card it was on, and nothing else.
 */
export function parseCommentIdentity(row: unknown): {
  readonly commentId: CommentId;
  readonly cardId: CardId;
} | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  if (!isCommentId(r["id"])) return null;
  if (!isCardId(r["card_id"])) return null;
  return {
    commentId: r["id"] as CommentId,
    cardId: r["card_id"] as CardId,
  };
}
