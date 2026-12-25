import { z } from "zod";

import {
  CardResponseSchema,
  cardsResponseSchema,
  isListId,
  type CardId,
  type ListId,
  type UserId,
} from "@teammate/shared";

import type { Card } from "./cardReducer";
import { strictParseCardRow } from "./cardRow";
import type { ApiClient } from "@/lib/api/client";

function toCard(row: z.infer<typeof CardResponseSchema>): Card {
  return strictParseCardRow(row);
}

interface CardRepository {
  list(boardId: string, listIds: readonly ListId[]): Promise<Card[]>;
  listAll(boardId: string): Promise<Card[]>;
  create(input: {
    boardId: string;
    id: CardId;
    listId: ListId;
    title: string;
    position: number;
    userId: UserId;
  }): Promise<Card>;
  update(
      cardId: CardId,
      patch: {
        title?: string | undefined;
        labels?: string[] | undefined;
        assignee_ids?: UserId[] | undefined;
        due_at?: string | null | undefined;
        baseUpdatedAt?: string | undefined;
      },
    ): Promise<Card>;
  move(
    cardId: CardId,
    listId: ListId,
    position: number,
    baseUpdatedAt?: string | undefined,
  ): Promise<Card>;
  delete(cardId: CardId): Promise<void>;
}

async function fetchBoardCards(
  api: ApiClient,
  boardId: string,
): Promise<Card[]> {
  const rows = await api.get(`/api/v1/boards/${boardId}/cards`, cardsResponseSchema);
  return rows
    .filter((row) => row.archived_at === null && isListId(row.list_id))
    .map(toCard);
}

/**
 * Card persistence over the FastAPI backend. The backend enforces RLS against
 * the caller's Supabase-verified JWT, so the web sends only the access token
 * and never touches Supabase directly for data.
 */
export function createCardRepository(api: ApiClient): CardRepository {
  return {
    async listAll(boardId: string): Promise<Card[]> {
      return fetchBoardCards(api, boardId);
    },
    async list(boardId: string, listIds: readonly ListId[]): Promise<Card[]> {
      // No allowed lists means there is nothing to show; short-circuit so a
      // board with no lists still costs zero requests.
      if (listIds.length === 0) return [];
      const allowed = new Set<ListId>(listIds);
      const cards = await fetchBoardCards(api, boardId);
      return cards.filter((card) => allowed.has(card.list_id));
    },
    async create(input: {
      boardId: string;
      id: CardId;
      listId: ListId;
      title: string;
      position: number;
      userId: UserId;
    }): Promise<Card> {
      const row = await api.post(
        `/api/v1/boards/${input.boardId}/lists/${input.listId}/cards`,
        {
          id: input.id,
          title: input.title,
          position: input.position,
        },
        CardResponseSchema,
      );
      return toCard(row);
    },
    async update(
      cardId: CardId,
      patch: {
        title?: string | undefined;
        labels?: string[] | undefined;
        assignee_ids?: UserId[] | undefined;
        due_at?: string | null | undefined;
        baseUpdatedAt?: string | undefined;
      },
    ): Promise<Card> {
      const body: Record<string, unknown> = {};
      if (patch.title !== undefined) body["title"] = patch.title;
      if (patch.labels !== undefined) body["labels"] = patch.labels;
      if (patch.assignee_ids !== undefined) body["assignee_ids"] = patch.assignee_ids;
      if (patch.due_at !== undefined) body["due_at"] = patch.due_at;
      if (patch.baseUpdatedAt !== undefined) {
        body["base_updated_at"] = patch.baseUpdatedAt;
      }
      const row = await api.patch(
        `/api/v1/cards/${cardId}`,
        body,
        CardResponseSchema,
      );
      return toCard(row);
    },
    async move(
      cardId: CardId,
      listId: ListId,
      position: number,
      baseUpdatedAt?: string | undefined,
    ): Promise<Card> {
      const body: Record<string, unknown> = { list_id: listId, position };
      if (baseUpdatedAt !== undefined) {
        body["base_updated_at"] = baseUpdatedAt;
      }
      const row = await api.patch(
        `/api/v1/cards/${cardId}`,
        body,
        CardResponseSchema,
      );
      return toCard(row);
    },
    async delete(cardId: CardId): Promise<void> {
      await api.delete(`/api/v1/cards/${cardId}`);
    },
  };
}
