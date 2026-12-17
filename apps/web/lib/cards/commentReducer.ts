import type { CardId, CommentId, UserId } from "@teammate/shared";

export interface CardComment {
  id: CommentId;
  card_id: CardId;
  author_id: UserId;
  body: string;
  created_at: string;
}

export interface CommentState {
  readonly byCard: ReadonlyMap<CardId, readonly CardComment[]>;
  /**
   * Comment ids each card carried in the last server snapshot.
   *
   * A snapshot answers with the comments the server had when it was asked,
   * so it can miss a row written after the query. Replacing every row with a
   * snapshot would drop that row. These ids say which rows the snapshot is
   * authoritative about, so a missing row means "deleted" only when the
   * previous snapshot had it.
   */
  readonly snapshotIdsByCard: ReadonlyMap<CardId, ReadonlySet<CommentId>>;
}

export type CommentAction =
  | {
      type: "hydrate";
      cardIds: readonly CardId[];
      comments: readonly CardComment[];
    }
  | { type: "upsert"; comment: CardComment }
  | { type: "remove"; cardId: CardId; commentId: CommentId };

export function createCommentState(): CommentState {
  return { byCard: new Map(), snapshotIdsByCard: new Map() };
}

export function commentsFor(
  state: CommentState,
  cardId: CardId,
): readonly CardComment[] {
  return state.byCard.get(cardId) ?? [];
}

function sortByCreatedAt(comments: readonly CardComment[]): CardComment[] {
  return [...comments].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export function commentReducer(
  state: CommentState,
  action: CommentAction,
): CommentState {
  switch (action.type) {
    case "hydrate": {
      const snapshotRowsByCard = new Map<CardId, CardComment[]>();
      const snapshotIdsByCard = new Map<CardId, Set<CommentId>>();
      for (const cardId of action.cardIds) {
        snapshotRowsByCard.set(cardId, []);
        snapshotIdsByCard.set(cardId, new Set());
      }
      for (const comment of action.comments) {
        const list = snapshotRowsByCard.get(comment.card_id);
        if (!list) continue;
        list.push(comment);
        snapshotIdsByCard.get(comment.card_id)?.add(comment.id);
      }

      const byCard = new Map<CardId, readonly CardComment[]>();
      const snapshotIdsNext = new Map<CardId, ReadonlySet<CommentId>>();
      for (const cardId of action.cardIds) {
        const snapshotRows = snapshotRowsByCard.get(cardId) ?? [];
        const snapshotIds = snapshotIdsByCard.get(cardId) ?? new Set<CommentId>();
        const previousSnapshotIds =
          state.snapshotIdsByCard.get(cardId) ?? new Set<CommentId>();
        const currentRows = state.byCard.get(cardId) ?? [];

        // A row the snapshot omits is gone from the server only when the
        // previous snapshot carried it. Otherwise the snapshot is older than
        // the row, so the row stays.
        const tooNewToBeMissing = currentRows.filter(
          (row) =>
            !snapshotIds.has(row.id) && !previousSnapshotIds.has(row.id),
        );

        byCard.set(
          cardId,
          sortByCreatedAt([...snapshotRows, ...tooNewToBeMissing]),
        );
        snapshotIdsNext.set(cardId, snapshotIds);
      }
      return { byCard, snapshotIdsByCard: snapshotIdsNext };
    }
    case "upsert": {
      const existing = state.byCard.get(action.comment.card_id) ?? [];
      const withoutSameId = existing.filter(
        (c) => c.id !== action.comment.id,
      );
      const byCard = new Map(state.byCard);
      byCard.set(
        action.comment.card_id,
        sortByCreatedAt([...withoutSameId, action.comment]),
      );
      return { byCard, snapshotIdsByCard: state.snapshotIdsByCard };
    }
    case "remove": {
      const existing = state.byCard.get(action.cardId);
      if (!existing) return state;
      const byCard = new Map(state.byCard);
      byCard.set(
        action.cardId,
        existing.filter((c) => c.id !== action.commentId),
      );
      return { byCard, snapshotIdsByCard: state.snapshotIdsByCard };
    }
    default:
      return state;
  }
}
