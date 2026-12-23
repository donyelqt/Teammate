"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { ulid, ulidToUUID } from "ulid";
import type { BoardId, CardId, CommentId, UserId } from "@teammate/shared";
import { isCommentId } from "@teammate/shared";

import { createClient } from "@/lib/supabase/client";
import { createCommentWithRetry } from "@/lib/cards/commentCreateOutcome";
import { createCommentRepository } from "@/lib/cards/commentRepository";
import { createAuthedApiClient } from "@/lib/api/sessionClient";
import { parseCommentRow, parseCommentIdentity } from "@/lib/cards/commentRow";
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
      const repo = createCommentRepository(createAuthedApiClient(supabase));
      try {
        // One request for the whole board: the API filters by the board's
        // cards under RLS, so this replaces the per-card fan-out.
        const comments = await repo.listForBoard(boardId);
        dispatchComments({ type: "hydrate", cardIds, comments });
      } catch {}
    },
    [boardId],
  );

  const onAddComment = useCallback(
    (cardId: CardId, body: string) => {
      const userId = userIdRef.current;
      if (!userId) return;
      const minted = ulidToUUID(ulid()).toLowerCase();
      if (!isCommentId(minted)) return;
      const commentId = minted;
      const optimistic: CardComment = {
        id: commentId,
        card_id: cardId,
        author_id: userId,
        body,
        created_at: new Date().toISOString(),
      };
      dispatchComments({ type: "upsert", comment: optimistic });
      const supabase = createClient();
      const repo = createCommentRepository(createAuthedApiClient(supabase));
      void createCommentWithRetry<CardComment>({
        create: () =>
          repo.create({ id: commentId, cardId, body, authorId: userId }),
        maxAttempts: 3,
      }).then((result) => {
        if (result.status === "created") {
          dispatchComments({ type: "upsert", comment: result.value });
        } else if (result.status === "permanent") {
          dispatchComments({ type: "remove", cardId, commentId });
        }
        // transient-exhausted: keep the optimistic comment visible (unconfirmed)
        // instead of silently deleting a comment the user never confirmed gone.
      });
    },
    [],
  );

  const onDeleteComment = useCallback(
    (cardId: CardId, commentId: CommentId) => {
      dispatchComments({ type: "remove", cardId, commentId });
      const supabase = createClient();
      const repo = createCommentRepository(createAuthedApiClient(supabase));
      void repo.delete(commentId).catch(() => {
        void loadComments(cardIdsRef.current);
      });
    },
    [loadComments],
  );

  useEffect(() => {
    const supabase = createClient();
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
          const comment = parseCommentRow(payload.new, "lenient");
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
          const identity = parseCommentIdentity(payload.old);
          if (!identity) return;
          if (!belongsToBoard(identity.cardId)) return;
          dispatchComments({
            type: "remove",
            cardId: identity.cardId,
            commentId: identity.commentId,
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