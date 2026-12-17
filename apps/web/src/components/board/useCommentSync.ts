"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { ulid, ulidToUUID } from "ulid";
import type { BoardId, CardId, CommentId, UserId } from "@teammate/shared";
import { isCommentId, isCardId } from "@teammate/shared";

import { createClient } from "@/lib/supabase/client";
import {
  createCommentRepository,
  toComment,
} from "@/lib/cards/commentRepository";
import {
  commentReducer,
  createCommentState,
  type CardComment,
  type CommentState,
} from "@/lib/cards/commentReducer";
import { commentBelongsToBoard } from "./commentScope";

export interface UseCommentSyncOptions {
  readonly boardId: BoardId;
}

export interface UseCommentSync {
  readonly commentState: CommentState;
  readonly setUserId: (userId: UserId | null) => void;
  readonly loadComments: (cardIds: readonly CardId[]) => Promise<void>;
  readonly onAddComment: (cardId: CardId, body: string) => void;
  readonly onDeleteComment: (cardId: CardId, commentId: CommentId) => void;
}

export function useCommentSync({
  boardId,
}: UseCommentSyncOptions): UseCommentSync {
  const [commentState, dispatchComments] = useReducer(
    commentReducer,
    undefined,
    createCommentState,
  );
  const cardIdsRef = useRef<readonly CardId[]>([]);
  const userIdRef = useRef<UserId | null>(null);

  const setUserId = useCallback((userId: UserId | null) => {
    userIdRef.current = userId;
  }, []);

  const loadComments = useCallback(
    async (cardIds: readonly CardId[]) => {
      if (cardIds.length === 0) return;
      cardIdsRef.current = cardIds;
      const supabase = createClient();
      const repo = createCommentRepository(supabase);
      try {
        const comments = await repo.list(cardIds);
        dispatchComments({ type: "hydrate", cardIds, comments });
      } catch {
        // A failed read leaves the current rows on screen. The next board
        // load or realtime event fills the gap.
      }
    },
    [],
  );

  const onAddComment = useCallback(
    (cardId: CardId, body: string) => {
      const userId = userIdRef.current;
      if (!userId) return;
      // The id is minted here so the optimistic row and the server row share
      // one identity. A separate server id would leave the optimistic row
      // unmatched, and the realtime echo would add a second copy of it.
      const commentId = ulidToUUID(ulid()).toLowerCase() as CommentId;
      const optimistic: CardComment = {
        id: commentId,
        card_id: cardId,
        author_id: userId,
        body,
        created_at: new Date().toISOString(),
      };
      dispatchComments({ type: "upsert", comment: optimistic });
      const supabase = createClient();
      const repo = createCommentRepository(supabase);
      void repo
        .create({ id: commentId, cardId, body, authorId: userId })
        .then((created) => {
          dispatchComments({ type: "upsert", comment: created });
        })
        .catch(() => {
          dispatchComments({
            type: "remove",
            cardId,
            commentId,
          });
        });
    },
    [],
  );

  const onDeleteComment = useCallback(
    (cardId: CardId, commentId: CommentId) => {
      dispatchComments({ type: "remove", cardId, commentId });
      const supabase = createClient();
      const repo = createCommentRepository(supabase);
      void repo.delete(commentId).catch(() => {
        void loadComments(cardIdsRef.current);
      });
    },
    [loadComments],
  );

  useEffect(() => {
    const supabase = createClient();
    // The comments table has no board column, so row level security scopes
    // rows by workspace, not by board. A comment written on another board in
    // the same workspace would otherwise enter this board's state. The card
    // ids on this board are the only comment ids this screen owns, so the
    // payload is gated on them.
    const belongsToBoard = (cardId: CardId): boolean =>
      commentBelongsToBoard(cardIdsRef.current, cardId);
    const channel = supabase
      .channel(`realtime:comments:${boardId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "comments",
        },
        (payload) => {
          const comment = toComment(payload.new);
          if (!comment) return;
          if (!belongsToBoard(comment.card_id)) return;
          dispatchComments({ type: "upsert", comment });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "comments",
        },
        (payload) => {
          const oldRow = payload.old as
            | { id?: unknown; card_id?: unknown }
            | undefined;
          if (!oldRow || typeof oldRow.id !== "string") return;
          if (!isCommentId(oldRow.id)) return;
          if (!isCardId(oldRow.card_id)) return;
          if (!belongsToBoard(oldRow.card_id)) return;
          dispatchComments({
            type: "remove",
            cardId: oldRow.card_id,
            commentId: oldRow.id,
          });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [boardId]);

  return {
    commentState,
    setUserId,
    loadComments,
    onAddComment,
    onDeleteComment,
  };
}