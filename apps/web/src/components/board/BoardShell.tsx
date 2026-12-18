 "use client";
 
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ulid, ulidToUUID } from "ulid";
import {
  isCardId,
  isWorkspaceId,
  type BoardId,
  type CardId,
  type CommentId,
  type ListId,
  type UserId,
  type WorkspaceId,
} from "@teammate/shared";


import {
  useRealtimeChannel,
  type RealtimeCardEvent,
} from "@/lib/realtime/useRealtimeChannel";
import {
  createCardState,
  cardReducer,
  isPending,
  type Card,
  resolveDropPositions,
} from "@/lib/cards/cardReducer";
import {
  blockerNotice,
  composerRestore,
  createBlocker,
} from "@/lib/cards/createGuard";
import { drainNotice } from "@/lib/cards/drainNotice";
import { createCardRepository } from "@/lib/cards/cardRepository";
import { createOfflineQueue, type QueuedWrite } from "@/lib/cards/offlineQueue";
import { createClient } from "@/lib/supabase/client";
import { resolveJwtUserId } from "@/lib/auth/jwtIdentity";
import {
  buildStaleNotice,
  persistQueue,
  reconnectOutcome,
  restoreStoredWrites,
} from "./useBoardCardSync";
import { CardItem } from "@/components/card/Card";
import { AddCard } from "@/components/card/AddCard";
import { BoardEmpty, BoardError, BoardLoading } from "./BoardStatus";
import { BoardHeader } from "./BoardHeader";
import { useCommentSync } from "./useCommentSync";
import {
  sortLists,
  strictParseListRow,
  type BoardList,
} from "./listRow";
import { commentsFor } from "@/lib/cards/commentReducer";
import {
  usePresence,
  type CardPresence,
} from "@/lib/realtime/usePresence";

function isNetworkFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.message === "Failed to fetch") return true;
  if (error.name === "TypeError") return true;
  return error.message.includes("network") || error.message.includes("fetch");
}

type SavePatch = {
  title?: string | undefined;
  labels?: string[] | undefined;
  assignee_ids?: UserId[] | undefined;
  due_at?: string | null | undefined;
};

/** A queued write older than this is discarded rather than replayed. */
const STALE_WRITE_MS = 24 * 60 * 60 * 1000;

export function BoardShell({ boardId }: { boardId: BoardId }) {
  const [lists, setLists] = useState<BoardList[]>([]);
  const [cardState, dispatch] = useReducer(
    cardReducer,
    undefined,
    createCardState,
  );
  // Set before the queue's first replay can land, because the queue is
  // constructed below and its run callback closes over this ref.
  const acknowledgeReplayRef = useRef<((cardId: CardId) => void) | null>(null);
  acknowledgeReplayRef.current = (cardId: CardId) => {
    dispatch({ type: "ack", cardId });
    // A successful replay means the offline notice is stale.
    setNotice((current) =>
      current && current.startsWith("Offline.") ? null : current,
    );
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [addingToListId, setAddingToListId] = useState<ListId | null>(null);
  const [addTitle, setAddTitle] = useState("");
  // Id and title are captured together so a save always pairs the card it
  // was started from with the text typed into that card's input.
  const [editing, setEditing] = useState<{
    id: CardId;
    title: string;
  } | null>(null);
  const [_dragOverCardId, setDragOverCardId] = useState<CardId | null>(null);

  const listIdsRef = useRef<ListId[]>([]);
  const repositoryRef = useRef<ReturnType<typeof createCardRepository> | null>(
    null,
  );
  const userIdRef = useRef<UserId | null>(null);
  // The session's identity as render sees it. A ref alone cannot trigger
  // the presence filter and comment ownership to re-read after a re-login,
  // so load() refreshes both the ref (for same-tick reads) and this state.
  const [currentUserId, setCurrentUserId] = useState<UserId | null>(null);
  // Positions minted locally per list, removed when the server acks the
  // create. Two creates landing in the same tick both read the same
  // pre-create card state, so this ref is what separates their positions.
  const pendingPositionsRef = useRef<Map<ListId, number[]>>(new Map());
  const offlineQueue = useRef(
    createOfflineQueue({
      isOnline: () => navigator.onLine,
      run: async (write: QueuedWrite) => {
        const repo = repositoryRef.current;
        if (!repo) throw new Error("repository not ready");
        switch (write.kind) {
          case "create":
            await repo.create({
              id: write.cardId,
              listId: write.listId,
              title: write.title,
              position: write.position,
              userId: write.userId,
            });
            break;
          case "update":
            await repo.update(write.cardId, {
              title: write.title,
              labels: write.labels,
              assignee_ids: write.assignee_ids,
              due_at: write.due_at,
            });
            break;
          case "delete":
            await repo.delete(write.cardId);
            break;
          case "move":
            await repo.move(write.cardId, write.listId, write.position);
            break;
        }
        // Only fire once the repository call has succeeded, so the card
        // leaves its pending "Saving…" state after a real replay.
        acknowledgeReplayRef.current?.(write.cardId);
      },
    }),
  ).current;
  const [boardName, setBoardName] = useState("Board");
  const [boardWorkspaceId, setBoardWorkspaceId] = useState<WorkspaceId | null>(
    null,
  );
  const {
    commentState,
    setUserId,
    loadComments,
    onAddComment,
    onDeleteComment,
  } = useCommentSync({ boardId: boardId });

  const load = useCallback(async () => {
    const supabase = createClient();
    repositoryRef.current = createCardRepository(supabase);

    // Writes queued in a previous tab survive in storage. Replay the ones
    // still recent; anything older than a day cannot be trusted to not
    // clobber newer server state, so it is reported and discarded.
    const { fresh, stale } = restoreStoredWrites(
      window.localStorage,
      Date.now(),
      STALE_WRITE_MS,
    );
    if (fresh.length > 0) offlineQueue.restore(fresh);
    if (stale.length > 0) setNotice(buildStaleNotice(stale.length));
    persistQueue(window.localStorage, offlineQueue.snapshot());

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (token) {
      const sub = resolveJwtUserId(token);
      // A malformed token leaves userIdRef unset, so writes fail with the
      // RLS error rather than being attributed to a stale identity.
      if (sub) {
        userIdRef.current = sub;
        setCurrentUserId(sub);
        setUserId(sub);
      }
    }

    const { data: listRows, error: listError } = await supabase
      .from("lists")
      .select("id, name, position")
      .eq("board_id", boardId);
    if (listError) throw new Error(listError.message);

    const parsedLists = (listRows ?? []).map((row) =>
      strictParseListRow(row),
    );
    const sortedLists = sortLists(parsedLists);
    setLists(sortedLists);
    const { data: boardRow } = await supabase
      .from("boards")
      .select("name, workspace_id")
      .eq("id", boardId)
      .maybeSingle();
    if (boardRow && typeof boardRow.name === "string" && boardRow.name.length > 0) {
      setBoardName(boardRow.name);
    }
    // The workspace id reaches the settings link, so it is only set after
    // the guard. A malformed value leaves the link off instead of building
    // a URL with a bad id.
    if (boardRow && isWorkspaceId(boardRow.workspace_id)) {
      setBoardWorkspaceId(boardRow.workspace_id);
    }
    const ids = sortedLists.map((l) => l.id);
    listIdsRef.current = ids;

    const cards = await repositoryRef.current.list(ids);
    dispatch({ type: "hydrate", cards });

    const cardIds = cards.map((c) => c.id);
    // A failed comment read must not fail the board load. The cards are the
    // board; comments are a layer on top of them.
    void loadComments(cardIds);
  }, [boardId, offlineQueue, loadComments, setUserId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    load()
      .then(() => {
        if (!active) return;
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [load]);

  const handleEvent = useCallback((event: RealtimeCardEvent) => {
    if (event.event === "DELETE") {
      const cardId = event.cardId;
      if (cardId) {
        dispatch({ type: "remoteDelete", cardId });
      }
      return;
    }
    const card = event.card;
    if (!listIdsRef.current.includes(card.list_id)) return;
    dispatch({ type: "remoteUpsert", card });
  }, []);

  const { status: channelStatus } = useRealtimeChannel(boardId, {
    onEvent: handleEvent,
    listIds: lists.map((l) => l.id),
  });
  const reconnectedRef = useRef(false);
  useEffect(() => {
    if (channelStatus === "error") {
      reconnectedRef.current = true;
      return;
    }
    const outcome = reconnectOutcome(channelStatus, reconnectedRef.current);
    if (!outcome) return;
    reconnectedRef.current = false;
    if (outcome.flush) offlineQueue.flush();
    // A drop only becomes visible after the replay finishes, so read the
    // queue's counter inside the timer. The flush and the report live in
    // one effect on purpose: two effects cannot share the reconnect latch,
    // because the flush clears it before the second effect reads it in the
    // same commit, which made the dropped-write notice unreachable.
    const timer = setTimeout(() => {
      const { notice, droppedCardIds } = drainNotice(offlineQueue);
      for (const cardId of droppedCardIds) acknowledgeReplayRef.current?.(cardId);
      if (notice) setNotice(notice);
    }, 1000);
    return () => clearTimeout(timer);
  }, [channelStatus, offlineQueue]);
  // Queued writes are re-attempted whenever the browser reports being
  // online. A low-frequency watcher covers the case the realtime channel
  // cannot: it can stay "subscribed" across a dropped connection, so no
  // channel-status transition would ever fire a flush.
  // The queue size is read inside each tick, never once at setup: writes
  // restored from storage after this effect ran would otherwise be
  // invisible to the watcher and never flushed.
  useEffect(() => {
    const timer = setInterval(() => {
      if (!navigator.onLine) return;
      // ADR-0007: wait for the head write's backoff before retrying.
      if (offlineQueue.nextRetryMs() > 0) return;
      if (offlineQueue.size() === 0) return;
      offlineQueue.flush();
      // A write the server rejected twice leaves the queue here, so the
      // watcher reports it too. Reading takeDropped only in the reconnect
      // effect left these drops silent.
      const { notice, droppedCardIds } = drainNotice(offlineQueue);
      // A dropped write never replayed, so nothing will fire its ack. Clear
      // each card's optimistic state here or the header stays "Saving…".
      for (const cardId of droppedCardIds) acknowledgeReplayRef.current?.(cardId);
      if (notice) setNotice(notice);
    }, 250);
    return () => clearInterval(timer);
  }, [offlineQueue]);
  // Mirror the queue into storage so a reload or a closed tab does not
  // lose writes that never reached the server. An empty queue clears it.
  useEffect(() => {
    persistQueue(window.localStorage, offlineQueue.snapshot());
  }, [notice, offlineQueue, cardState]);
  // Persist the restored queue before any tab left open can unload.
  useEffect(() => {
    const persist = () => persistQueue(window.localStorage, offlineQueue.snapshot());
    window.addEventListener("pagehide", persist);
    return () => window.removeEventListener("pagehide", persist);
  }, [offlineQueue]);
  const {
    presenceByCard,
    startEditing: startPresenceEditing,
    stopEditing: stopPresenceEditing,
  } = usePresence({
    boardId: boardId,
    cardIds: cardState.cards.map((c) => c.id),
  });



  const createCard = useCallback(
    async (listId: ListId, title: string) => {
      const trimmed = title.trim();
      const repo = repositoryRef.current;
      const userId = userIdRef.current;
      // Checked before any dispatch, so a create that cannot run says why
      // instead of dropping the typed title.
      const blocked = createBlocker({
        title: trimmed,
        hasRepository: repo !== null,
        hasUser: userId !== null,
      });
      if (blocked) {
        const notice = blockerNotice(blocked);
        if (notice) {
          setNotice(notice);
          setAddingToListId(listId);
          setAddTitle(trimmed);
        }
        return;
      }
      if (!repo || !userId) return;

      const minted = ulidToUUID(ulid()).toLowerCase();
      if (!isCardId(minted)) return;
      const cardId = minted;
      // Positions minted for this list are already gone from cardState in
      // the same tick, so they are added back for the max() below. Two
      // creates in one tick then get distinct positions instead of both
      // reading the pre-create state and colliding on the same one.
      const pendingForList = pendingPositionsRef.current.get(listId) ?? [];
      const listCards = cardState.cards.filter((c) => c.list_id === listId);
      const position =
        listCards.length > 0 || pendingForList.length > 0
          ? Math.max(
              ...[...listCards.map((c) => c.position), ...pendingForList],
            ) + 1
          : 0;

      const optimisticCard: Card = {
        id: cardId,
        list_id: listId,
        title: trimmed,
        position,
        labels: [],
        assignee_ids: [],
        due_at: null,
      };
      dispatch({
        type: "optimistic",
        mutation: { kind: "create", card: optimisticCard },
      });
      const pendingList =
        pendingPositionsRef.current.get(listId) ?? [];
      pendingList.push(position);
      pendingPositionsRef.current.set(listId, pendingList);
      const retirePendingPosition = () => {
        const list = pendingPositionsRef.current.get(listId);
        if (!list) return;
        const index = list.indexOf(position);
        if (index >= 0) list.splice(index, 1);
        if (list.length === 0) pendingPositionsRef.current.delete(listId);
      };

      try {
        await repo.create({
          id: cardId,
          listId,
          title: trimmed,
          position,
          userId,
        });
        retirePendingPosition();
        dispatch({ type: "ack", cardId });
      } catch (err: unknown) {
        retirePendingPosition();
        // The card is already on screen. Keep it there and replay the write
        // when the connection returns instead of rolling it back.
        offlineQueue.enqueue({
          kind: "create",
          cardId,
          listId,
          title: trimmed,
          position,
          userId,
        });
        setNotice(
          isNetworkFailure(err)
            ? "Offline. Card will sync when you're back."
            : err instanceof Error
              ? err.message
              : "Could not create card",
        );
        setAddingToListId(listId);
        setAddTitle(trimmed);
      }
    },
    [cardState.cards, offlineQueue],
  );

  const saveCard = useCallback(
    async (cardId: CardId, patch: SavePatch) => {
      const repo = repositoryRef.current;
      if (!repo) return;
      dispatch({
        type: "optimistic",
        mutation: { kind: "update", cardId, ...patch },
      });
      try {
        await repo.update(cardId, {
          title: patch.title,
          labels: patch.labels,
          assignee_ids: patch.assignee_ids,
          due_at: patch.due_at,
        });
        dispatch({ type: "ack", cardId });
      } catch (err: unknown) {
        // Keep the optimistic edit visible and replay it on reconnect.
        offlineQueue.enqueue({
          kind: "update",
          cardId,
          title: patch.title,
          labels: patch.labels,
          assignee_ids: patch.assignee_ids,
          due_at: patch.due_at,
        });
        setNotice(isNetworkFailure(err) ? "Offline. Edit will sync when you're back." : "Could not save card. Reload to resync.");
      }
    },
    [offlineQueue],
  );
  const onEditLabels = useCallback(
    (cardId: CardId, labels: string[]) => {
      void saveCard(cardId, { labels });
    },
    [saveCard],
  );

  const onEditAssignees = useCallback(
    (cardId: CardId, assignee_ids: UserId[]) => {
      void saveCard(cardId, { assignee_ids });
    },
    [saveCard],
  );

  const onEditDueDate = useCallback(
    (cardId: CardId, due_at: string | null) => {
      void saveCard(cardId, { due_at });
    },
    [saveCard],
  );

  const deleteCard = useCallback(async (cardId: CardId) => {
    const repo = repositoryRef.current;
    if (!repo) return;
    dispatch({ type: "optimistic", mutation: { kind: "delete", cardId } });
try {
        await repo.delete(cardId);
        dispatch({ type: "ack", cardId });
      } catch (err: unknown) {
        // The card is gone from the screen already; replay the delete so
        // the server agrees when the connection returns.
        offlineQueue.enqueue({ kind: "delete", cardId });
        setNotice(isNetworkFailure(err) ? "Offline. Delete will sync when you're back." : "Could not delete card. Reload to resync.");
      }
  }, [offlineQueue]);

  const moveCard = useCallback(
    async (cardId: CardId, listId: ListId, position: number) => {
      const repo = repositoryRef.current;
      if (!repo) return;
      dispatch({
        type: "optimistic",
        mutation: { kind: "move", cardId, listId, position },
      });
      try {
        await repo.move(cardId, listId, position);
        dispatch({ type: "ack", cardId });
      } catch (err: unknown) {
        // The card already sits in its new list on screen; replay the move.
        offlineQueue.enqueue({ kind: "move", cardId, listId, position });
        setNotice(isNetworkFailure(err) ? "Offline. Move will sync when you're back." : "Could not move card. Reload to resync.");
      }
    },
    [offlineQueue],
  );


  const refresh = useCallback(() => {
    setNotice(null);
    setError(null);
    setAddingToListId(null);
    setEditing(null);
    load().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Failed to load");
    });
  }, [load]);

  if (loading) return <BoardLoading />;
  if (error) return <BoardError error={error} onRetry={refresh} />;
  if (lists.length === 0) return <BoardEmpty />;

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <BoardHeader
        boardName={boardName}
        pending={cardState.pending.size > 0}
        workspaceId={boardWorkspaceId}
        boardId={boardId}
      />
      {notice ? (
        <p
          role="status"
          className="border-b border-border/15 bg-surface px-5 py-2 text-sm font-medium text-warning"
        >
          {notice}
        </p>
      ) : null}
      <main id="main" className="flex-1 overflow-x-auto">
        <div className="flex items-start gap-4 px-5 py-6 sm:px-7">
          {lists.map((list) => {
            const cards = cardState.cards.filter(
              (card) => card.list_id === list.id,
            );
            return (
              <section
                key={list.id}
                aria-label={list.name}
                className="w-72 shrink-0 rounded-[4px] bg-surface-2 p-3"
              >
                <div className="mb-2 flex items-baseline gap-2 px-1">
                  <h2 className="text-[15px] font-bold tracking-[-0.02em] text-foreground">
                    {list.name}
                  </h2>
                  <span className="text-xs font-medium text-muted">{cards.length}</span>
                </div>
                <div className="flex flex-col gap-2">
                  {cards.map((card) => (
                    <CardItem
                      key={card.id}
                      card={card}
                      editing={editing?.id === card.id}
                      editTitle={editing?.id === card.id ? editing.title : ""}
                      isPending={isPending(cardState, card.id)}
                      isDraggingOver={_dragOverCardId === card.id}
                      presence={(
                        (presenceByCard.get(card.id) ?? []).filter(
                          (p: CardPresence) => p.user_id !== currentUserId,
                        ).map((p: CardPresence) => p.user_id.slice(0, 8))
                      )}
                      onEditStart={(target) => {
                        setEditing({ id: target.id, title: target.title });
                        startPresenceEditing(target.id);
                      }}
                      onEditChange={(title) =>
                        setEditing((current) =>
                          current && current.id === card.id
                            ? { id: current.id, title }
                            : current,
                        )
                      }
                      onEditSave={() => {
                        if (!editing || editing.id !== card.id) return;
                        stopPresenceEditing(editing.id);
                        const title = editing.title;
                        setEditing(null);
                        void saveCard(editing.id, { title });
                      }}
                      onEditCancel={() => {
                        if (editing?.id === card.id) {
                          stopPresenceEditing(editing.id);
                        }
                        setEditing(null);
                      }}
                      onEditLabels={(cardId, labels) =>
                        void onEditLabels(cardId, labels)
                      }
                      onEditAssignees={(cardId, assignee_ids) =>
                        void onEditAssignees(cardId, assignee_ids)
                      }
                      onEditDueDate={(cardId, due_at) =>
                        void onEditDueDate(cardId, due_at)
                      }
                      onDelete={(target) => void deleteCard(target.id)}
                      onDragStart={() => {
                        // Card.tsx re-derives the dragged id from
                        // dataTransfer, so the drop target needs no
                        // shared ref.
                      }}
                      onDragOver={(draggedCardId) => {
                        setDragOverCardId(
                          card.id === draggedCardId ? null : card.id,
                        );
                      }}
                      onDragLeave={() => setDragOverCardId(null)}
                      onDrop={(draggedCardId) => {
                        const targetId = card.id;
                        if (draggedCardId && draggedCardId !== targetId) {
                          const draggedCard = cardState.cards.find(
                            (c) => c.id === draggedCardId,
                          );
                          const targetCard = cardState.cards.find(
                            (c) => c.id === targetId,
                          );
                          if (draggedCard && targetCard) {
                            // The dragged card takes the target's slot;
                            // the target shifts down one so the two do
                            // not share a position.
                            const { draggedPosition, targetPosition } =
                              resolveDropPositions(
                                cardState.cards,
                                draggedCardId,
                                targetId,
                              );
                            void moveCard(
                              draggedCardId,
                              targetCard.list_id,
                              draggedPosition,
                            );
                            void moveCard(
                              targetId,
                              targetCard.list_id,
                              targetPosition,
                            );
                          }
                        }
                      }}
                      comments={commentsFor(commentState, card.id)}
                      currentUserId={currentUserId}
                      onAddComment={(body: string) =>
                        void onAddComment(card.id, body)
                      }
                      onDeleteComment={(commentId: CommentId) =>
                        void onDeleteComment(card.id, commentId)
                      }
                    />
                  ))}
                </div>
                <div className="mt-3">
                  <AddCard
                    adding={addingToListId === list.id}
                    addTitle={addTitle}
                    onAddStart={() => {
                      setAddingToListId(list.id);
                      setAddTitle("");
                    }}
                    onAddChange={setAddTitle}
                    onAddSubmit={() => {
                      const target = addingToListId;
                      const title = addTitle;
                      if (!target) return;
                      const blocked = createBlocker({
                        title,
                        hasRepository: repositoryRef.current !== null,
                        hasUser: userIdRef.current !== null,
                      });
                      if (composerRestore(blocked) === "keep") {
                        void createCard(target, title);
                        return;
                      }
                      setAddingToListId(null);
                      setAddTitle("");
                      void createCard(target, title);
                    }}
                    onAddCancel={() => setAddingToListId(null)}
                  />
                </div>
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
}