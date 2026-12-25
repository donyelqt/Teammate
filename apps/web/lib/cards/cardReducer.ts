import type { CardId, ListId, UserId } from "@teammate/shared";

export interface Card {
  id: CardId;
  list_id: ListId;
  title: string;
  position: number;
  labels: readonly string[];
  assignee_ids: readonly UserId[];
  due_at: string | null;
  // Server version the client last saw. Absent for an optimistic card that
  // has not been acknowledged, so there is no base to send with it.
  updated_at?: string | undefined;
}

export type CardMutation =
  | { kind: "create"; card: Card }
  | { kind: "update"; cardId: CardId; title?: string | undefined; labels?: string[] | undefined; assignee_ids?: UserId[] | undefined; due_at?: string | null | undefined }
  | { kind: "delete"; cardId: CardId }
  | { kind: "move"; cardId: CardId; listId: ListId; position: number };

export interface CardState {
  cards: Card[];
  pending: Set<CardId>;
}

export type CardAction =
  | { type: "hydrate"; cards: Card[] }
  | { type: "optimistic"; mutation: CardMutation }
  | { type: "ack"; cardId: CardId }
  | { type: "remoteUpsert"; card: Card }
  | { type: "remoteDelete"; cardId: CardId };

export interface DropPositionInput {
  id: string;
  position: number;
}

export function resolveDropPositions(
  cards: DropPositionInput[],
  draggedId: string,
  targetId: string,
): { draggedPosition: number; targetPosition: number } {
  const target = cards.find((c) => c.id === targetId);
  if (!target) throw new Error(`unknown target ${targetId}`);
  const targetIndex = cards
    .filter((c) => c.id !== draggedId)
    .findIndex((c) => c.id === targetId);
  if (targetIndex < 0) {
    throw new Error(`target ${targetId} is the dragged card`);
  }
  return { draggedPosition: targetIndex, targetPosition: targetIndex + 1 };
}

export function createCardState(): CardState {
  return { cards: [], pending: new Set() };
}

function sortCards(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => a.position - b.position);
}

export function cardReducer(state: CardState, action: CardAction): CardState {
  switch (action.type) {
    case "hydrate":
      return { cards: sortCards(action.cards), pending: new Set(state.pending) };
    case "optimistic": {
      const m = action.mutation;
      if (m.kind === "create") {
        return {
          cards: sortCards([...state.cards, m.card]),
          pending: new Set(state.pending).add(m.card.id),
        };
      }
      if (m.kind === "update") {
        return {
          cards: state.cards.map((c) => {
            if (c.id !== m.cardId) return c;
            const patch: Partial<Card> = {};
            if (m.title !== undefined) patch.title = m.title;
            if (m.labels !== undefined) patch.labels = m.labels;
            if (m.assignee_ids !== undefined) patch.assignee_ids = m.assignee_ids;
            if (m.due_at !== undefined) patch.due_at = m.due_at;
            return { ...c, ...patch };
          }),
          pending: new Set(state.pending).add(m.cardId),
        };
      }
      if (m.kind === "delete") {
        return {
          cards: state.cards.filter((c) => c.id !== m.cardId),
          pending: new Set(state.pending).add(m.cardId),
        };
      }
      if (m.kind === "move") {
        return {
          cards: state.cards.map((c) =>
            c.id === m.cardId
              ? { ...c, list_id: m.listId, position: m.position }
              : c,
          ),
          pending: new Set(state.pending).add(m.cardId),
        };
      }
      return state;
    }
    case "ack": {
      const next = new Set(state.pending);
      next.delete(action.cardId);
      return { ...state, pending: next };
    }
    case "remoteUpsert": {
      if (state.pending.has(action.card.id)) {
        // An optimistic mutation is still in flight; the echo must not
        // clobber the local card.
        return state;
      }
      const exists = state.cards.some((c) => c.id === action.card.id);
      const cards = exists
        ? state.cards.map((c) =>
            c.id === action.card.id ? action.card : c,
          )
        : sortCards([...state.cards, action.card]);
      return { ...state, cards };
    }
    case "remoteDelete": {
      const next = new Set(state.pending);
      next.delete(action.cardId);
      return {
        cards: state.cards.filter((c) => c.id !== action.cardId),
        pending: next,
      };
    }
    default:
      return state;
  }
}

export function isPending(state: CardState, cardId: CardId): boolean {
  return state.pending.has(cardId);
}