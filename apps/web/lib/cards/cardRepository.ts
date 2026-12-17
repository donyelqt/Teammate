import type { SupabaseClient } from "@supabase/supabase-js";
import type { CardId, ListId, UserId } from "@teammate/shared";
import type { Card } from "./cardReducer";
import { strictParseCardRow } from "./cardRow";

const CARD_SELECT =
  "id, list_id, title, position, labels, assignee_ids, due_at";

// Postgres unique_violation. The cards table has one unique constraint, the
// primary key on id, so this code on an insert means the row is already there.
const UNIQUE_VIOLATION = "23505";

function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === UNIQUE_VIOLATION;
}

interface CardRepository {
  list(listIds: readonly ListId[]): Promise<Card[]>;
  create(input: {
    id: CardId;
    listId: ListId;
    title: string;
    position: number;
    userId: UserId;
  }): Promise<Card>;
  update(cardId: CardId, patch: { title?: string | undefined; labels?: string[] | undefined; assignee_ids?: UserId[] | undefined; due_at?: string | null | undefined }): Promise<Card>;
  move(cardId: CardId, listId: ListId, position: number): Promise<void>;
  delete(cardId: CardId): Promise<void>;
}

export function createCardRepository(
  client: SupabaseClient,
): CardRepository {
  return {
    async list(listIds: readonly ListId[]): Promise<Card[]> {
      if (listIds.length === 0) return [];
      const { data, error } = await client
        .from("cards")
        .select(CARD_SELECT)
        .in("list_id", listIds)
        .is("archived_at", null);
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => strictParseCardRow(row));
    },
    async create(input: {
      id: CardId;
      listId: ListId;
      title: string;
      position: number;
      userId: UserId;
    }): Promise<Card> {
      const { data, error } = await client
        .from("cards")
        .insert({
          id: input.id,
          list_id: input.listId,
          title: input.title,
          position: input.position,
          created_by: input.userId,
        })
        .select(CARD_SELECT)
        .single();
      if (!error) return strictParseCardRow(data);
      if (isUniqueViolation(error)) {
        // The write may already be on the server: the response was lost
        // after the insert committed. A replay must not re-insert, so read
        // the row that exists and treat that as the write landing.
        const { data: existing, error: selectError } = await client
          .from("cards")
          .select(CARD_SELECT)
          .eq("id", input.id)
          .maybeSingle();
        if (selectError) throw new Error(selectError.message);
        // A row that cannot be read back is not the row that was written, so
        // the replay stays unresolved and the original error surfaces.
        if (existing) return strictParseCardRow(existing);
      }
      throw new Error(error.message);
    },
    async update(cardId: CardId, patch: { title?: string | undefined; labels?: string[] | undefined; assignee_ids?: UserId[] | undefined; due_at?: string | null | undefined }): Promise<Card> {
      const { data, error } = await client
        .from("cards")
        .update({
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.labels !== undefined ? { labels: patch.labels } : {}),
          ...(patch.assignee_ids !== undefined ? { assignee_ids: patch.assignee_ids } : {}),
          ...(patch.due_at !== undefined ? { due_at: patch.due_at } : {}),
        })
        .eq("id", cardId)
        .select(CARD_SELECT)
        .single();
      if (error) throw new Error(error.message);
      return strictParseCardRow(data);
    },
    async move(cardId: CardId, listId: ListId, position: number): Promise<void> {
      const { error } = await client
        .from("cards")
        .update({ list_id: listId, position })
        .eq("id", cardId);
      if (error) throw new Error(error.message);
    },
    async delete(cardId: CardId): Promise<void> {
      const { error } = await client
        .from("cards")
        .delete()
        .eq("id", cardId);
      if (error) throw new Error(error.message);
    },
  };
}