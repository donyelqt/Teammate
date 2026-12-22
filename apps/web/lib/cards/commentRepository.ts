import { z } from "zod";

import type { BoardId, CardId, CommentId, UserId } from "@teammate/shared";
import type { ApiClient } from "@/lib/api/client";
import type { CardComment } from "./commentReducer";
import { strictParseCommentRow } from "./commentRow";

const CommentResponseSchema = z.object({
  id: z.string(),
  card_id: z.string(),
  author_id: z.string(),
  body: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});
type CommentResponse = z.infer<typeof CommentResponseSchema>;

function toComment(row: CommentResponse): CardComment {
  return strictParseCommentRow(row);
}

export interface CommentRepository {
  listForBoard(boardId: BoardId): Promise<CardComment[]>;
  list(cardId: CardId): Promise<CardComment[]>;
  create(input: {
    id: CommentId;
    cardId: CardId;
    body: string;
    authorId: UserId;
  }): Promise<CardComment>;
  delete(commentId: CommentId): Promise<void>;
}

/**
 * Comment persistence over the FastAPI backend (single-card list; the caller
 * merges per card). RLS is enforced against the caller's JWT server-side.
 */
export function createCommentRepository(api: ApiClient): CommentRepository {
  return {
    async list(cardId: CardId): Promise<CardComment[]> {
      const rows = await api.get(
        `/api/v1/cards/${cardId}/comments`,
        z.array(CommentResponseSchema),
      );
      return rows.map(toComment);
    },
    async listForBoard(boardId: BoardId): Promise<CardComment[]> {
      const rows = await api.get(
        `/api/v1/boards/${boardId}/comments`,
        z.array(CommentResponseSchema),
      );
      return rows.map(toComment);
    },
    async create(input: {
      id: CommentId;
      cardId: CardId;
      body: string;
      authorId: UserId;
    }): Promise<CardComment> {
      const row = await api.post(
        `/api/v1/cards/${input.cardId}/comments`,
        { id: input.id, body: input.body },
        CommentResponseSchema,
      );
      return toComment(row);
    },
    async delete(commentId: CommentId): Promise<void> {
      await api.delete(`/api/v1/comments/${commentId}`);
    },
  };
}
