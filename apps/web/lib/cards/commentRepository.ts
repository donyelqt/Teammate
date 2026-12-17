import type { SupabaseClient } from "@supabase/supabase-js";
import type { CardId, CommentId, UserId } from "@teammate/shared";

import type { CardComment } from "./commentReducer";
import { strictParseCommentRow } from "./commentRow";

const COMMENT_SELECT = "id, card_id, author_id, body, created_at";

// Postgres unique_violation. The comments table has one unique constraint,
// the primary key on id, so this code on an insert means the row is already
// there. The client mints the id, so a replayed write must read the existing
// row back instead of failing.
const UNIQUE_VIOLATION = "23505";

function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === UNIQUE_VIOLATION;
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
      return (data ?? []).map((row) => strictParseCommentRow(row));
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
      if (error) {
        if (!isUniqueViolation(error)) throw new Error(error.message);
        return readExisting(client, input.id);
      }
      return strictParseCommentRow(data);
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

async function readExisting(
  client: SupabaseClient,
  commentId: CommentId,
): Promise<CardComment> {
  const { data, error } = await client
    .from("comments")
    .select(COMMENT_SELECT)
    .eq("id", commentId)
    .single();
  if (error) throw new Error(error.message);
  return strictParseCommentRow(data);
}
