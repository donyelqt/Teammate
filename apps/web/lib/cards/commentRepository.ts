import type { SupabaseClient } from "@supabase/supabase-js";
import type { CardId, CommentId, UserId } from "@teammate/shared";
import { isCardId, isCommentId, isUserId } from "@teammate/shared";

import type { CardComment } from "./commentReducer";

const COMMENT_SELECT = "id, card_id, author_id, body, created_at";

const CommentRowSchema = {
  parse(row: unknown): CardComment {
    if (!row || typeof row !== "object") throw new Error("invalid comment row");
    const r = row as Record<string, unknown>;
    if (!isCommentId(r["id"])) throw new Error("invalid comment id");
    if (!isCardId(r["card_id"])) throw new Error("invalid card id");
    if (!isUserId(r["author_id"])) throw new Error("invalid author id");
    if (typeof r["body"] !== "string") throw new Error("invalid body");
    if (typeof r["created_at"] !== "string") throw new Error("invalid created_at");
    return {
      id: r["id"],
      card_id: r["card_id"],
      author_id: r["author_id"],
      body: r["body"],
      created_at: r["created_at"],
    };
  },
};

export function toComment(row: unknown): CardComment | null {
  try {
    return CommentRowSchema.parse(row);
  } catch {
    return null;
  }
}

export interface CommentRepository {
  list(cardIds: readonly CardId[]): Promise<CardComment[]>;
  create(input: {
    id: CommentId;
    cardId: CardId;
    body: string;
    authorId: UserId;
  }): Promise<CardComment>;
  delete(commentId: CommentId): Promise<void>;
}

export function createCommentRepository(
  client: SupabaseClient,
): CommentRepository {
  return {
    async list(cardIds: readonly CardId[]): Promise<CardComment[]> {
      if (cardIds.length === 0) return [];
      const { data, error } = await client
        .from("comments")
        .select(COMMENT_SELECT)
        .in("card_id", cardIds)
        .order("created_at", { ascending: true });
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => toComment(r)!).filter(Boolean) as CardComment[];
    },
    async create(input: {
      id: CommentId;
      cardId: CardId;
      body: string;
      authorId: UserId;
    }): Promise<CardComment> {
      const { data, error } = await client
        .from("comments")
        .insert({
          id: input.id,
          card_id: input.cardId,
          body: input.body,
          author_id: input.authorId,
        })
        .select(COMMENT_SELECT)
        .single();
      if (error) throw new Error(error.message);
      return toComment(data)!;
    },
    async delete(commentId: CommentId): Promise<void> {
      const { error } = await client
        .from("comments")
        .delete()
        .eq("id", commentId);
      if (error) throw new Error(error.message);
    },
  };
}