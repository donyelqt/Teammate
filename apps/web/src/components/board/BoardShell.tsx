 "use client";
 
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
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
import { createBoardRepository } from "@/lib/boards/boardRepository";
import { createAuthedApiClient } from "@/lib/api/sessionClient";
import { createOfflineQueue, type QueuedWrite } from "@/lib/cards/offlineQueue";
import {
  offlineQueueScopeKey,
} from "@/lib/cards/offlineQueueStorage";
import { createClient } from "@/lib/supabase/client";
import { resolveJwtUserId } from "@/lib/auth/jwtIdentity";
import {
  buildStaleNotice,
  persistQueue,
  reconnectOutcome,
  restoreStoredWrites,
  shouldFlushQueue,
} from "./useBoardCardSync";
import { CardItem } from "@/components/card/Card";
import { AddCard } from "@/components/card/AddCard";
import { BoardEmpty, BoardError, BoardLoading } from "./BoardStatus";
import { BoardHeader } from "./BoardHeader";
import { useCommentSync } from "./useCommentSync";
import type { BoardList } from "@/lib/boards/listRow";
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

const STALE_WRITE_MS = 24 * 60 * 60 * 1000;

export function BoardShell({ boardId }: { boardId: BoardId }) {
  const [lists, setLists] = useState<BoardList[]>([]);
  const [cardState, dispatch] = useReducer(
    cardReducer,
    undefined,
    createCardState,
  );
  const acknowledgeReplayRef = useRef<((cardId: CardId) => void) | null>(null);
  acknowledgeReplayRef.current = (cardId: CardId) => {
    dispatch({ type: "ack", cardId });
    setNotice((current) =>
      current && current.startsWith("Offline.") ? null : current,
    );
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [addingToListId, setAddingToListId] = useState<ListId | null>(null);
  const [addTitle, setAddTitle] = useState("");
  const [editing, setEditing] = useState<{
    id: CardId;
    title: string;
    baseUpdatedAt: string | null;
  } | null>(null);
  const [_dragOverCardId, setDragOverCardId] = useState<CardId | null>(null);

  const listIdsRef = useRef<ListId[]>([]);
  const repositoryRef = useRef<ReturnType<typeof createCardRepository> | null>(
    null,
  );
  const userIdRef = useRef<UserId | null>(null);
  const [currentUserId, setCurrentUserId] = useState<UserId | null>(null);
  const [loadedBoardId, setLoadedBoardId] = useState<BoardId | null>(null);
  const queueScope =
    loadedBoardId === boardId && currentUserId
      ? offlineQueueScopeKey(currentUserId, boardId)
      : null;
  const pendingPositionsRef = useRef<Map<ListId, number[]>>(new Map());
  const versionsRef = useRef<Map<CardId, string>>(new Map());
  const offlineQueue = useRef(
    createOfflineQueue({
      isOnline: () => navigator.onLine,
      run: async (write: QueuedWrite) => {
        const repo = repositoryRef.current;
        if (!repo) throw new Error("repository not ready");
        switch (write.kind) {
          case "create": {
            const created = await repo.create({
              boardId: boardIdRef.current,
              id: write.cardId,
              listId: write.listId,
              title: write.title,
              position: write.position,
              userId: write.userId,
            });
            if (created.updated_at !== undefined) {
              versionsRef.current.set(created.id, created.updated_at);
            }
            break;
          }
          case "update": {
            const base =
              write.baseUpdatedAt ??
              versionsRef.current.get(write.cardId) ??
              null;
            const updated = await repo.update(write.cardId, {
              title: write.title,
              labels: write.labels,
              assignee_ids: write.assignee_ids,
              due_at: write.due_at,
              baseUpdatedAt: base ?? undefined,
            });
            if (updated.updated_at !== undefined) {
              versionsRef.current.set(write.cardId, updated.updated_at);
            }
            break;
          }
          case "delete":
            versionsRef.current.delete(write.cardId);
            await repo.delete(write.cardId);
            break;
          case "move": {
            const base =
              write.baseUpdatedAt ??
              versionsRef.current.get(write.cardId) ??
              null;
            const moved = await repo.move(
              write.cardId,
              write.listId,
              write.position,
              base ?? undefined,
            );
            if (moved.updated_at !== undefined) {
              versionsRef.current.set(write.cardId, moved.updated_at);
            }
            break;
          }
        }
        acknowledgeReplayRef.current?.(write.cardId);
      },
    }),
  ).current;
  const boardIdRef = useRef(boardId);
  boardIdRef.current = boardId;
  const loadedBoardRef = useRef<BoardId | null>(null);
  const loadedUserRef = useRef<UserId | null>(null);
  const enqueueWrite = useCallback(
    (write: QueuedWrite) => {
      offlineQueue.enqueue(write);
      if (queueScope) {
        persistQueue(window.localStorage, offlineQueue.snapshot(), queueScope);
      }
    },
    [offlineQueue, queueScope],
  );
  const [boardName, setBoardName] = useState("Board");
  const [boardWorkspaceId, setBoardWorkspaceId] = useState<WorkspaceId | null>(
    null,
  );
  const cardsByList = useMemo(() => {
    const grouped = new Map<ListId, Card[]>();
    for (const card of cardState.cards) {
      const bucket = grouped.get(card.list_id);
      if (bucket) bucket.push(card);
      else grouped.set(card.list_id, [card]);
    }
    for (const bucket of grouped.values()) {
      bucket.sort((a, b) => a.position - b.position);
    }
    return grouped;
  }, [cardState.cards]);
  const {
    commentState,
    setUserId,
    loadComments,
    onAddComment,
    onDeleteComment,
  } = useCommentSync({ boardId: boardId });

  const load = useCallback(async () => {
    const supabase = createClient();
    const api = createAuthedApiClient(supabase);
    const cardRepository = createCardRepository(api);
    repositoryRef.current = cardRepository;
    const boardRepository = createBoardRepository(api);

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    let subscriber = userIdRef.current;
    if (token) {
      const sub = resolveJwtUserId(token);
      if (sub) {
        subscriber = sub;
        userIdRef.current = sub;
        setCurrentUserId(sub);
        setUserId(sub);
      }
    }

    if (!subscriber) {
      offlineQueue.clear();
      loadedBoardRef.current = null;
      loadedUserRef.current = null;
      setLoadedBoardId(null);
    } else {
      const scope = offlineQueueScopeKey(subscriber, boardId);
      const sameScope =
        loadedBoardRef.current === boardId && loadedUserRef.current === subscriber;
      if (!sameScope) {
        offlineQueue.clear();
        loadedBoardRef.current = boardId;
        loadedUserRef.current = subscriber;
        const { fresh, stale } = restoreStoredWrites(
          window.localStorage,
          scope,
          Date.now(),
          STALE_WRITE_MS,
        );
        if (fresh.length > 0) offlineQueue.restore(fresh);
        if (stale.length > 0) setNotice(buildStaleNotice(stale.length));
      }
      persistQueue(window.localStorage, offlineQueue.snapshot(), scope);
      setLoadedBoardId(boardId);
    }

    const [{ name, workspaceId }, lists, boardCards] = await Promise.all([
      boardRepository.get(boardId),
      boardRepository.list(boardId),
      cardRepository.listAll(boardId),
    ]);
    setLists(lists);
    if (typeof name === "string" && name.length > 0) setBoardName(name);
    if (workspaceId && isWorkspaceId(workspaceId)) setBoardWorkspaceId(workspaceId);
    const ids = lists.map((l) => l.id);
    listIdsRef.current = ids;
    const allowedListIds = new Set(ids);
    const cards = boardCards.filter((card) => allowedListIds.has(card.list_id));
    for (const card of cards) {
      if (card.updated_at !== undefined) {
        versionsRef.current.set(card.id, card.updated_at);
      }
    }
    dispatch({ type: "hydrate", cards });

    const cardIds = cards.map((c) => c.id);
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
    if (card.updated_at !== undefined) {
      versionsRef.current.set(card.id, card.updated_at);
    }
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
    if (outcome.flush) void load(); // resync: refetch remote state missed during disconnect
    const timer = setTimeout(() => {
      const { notice, droppedCardIds } = drainNotice(offlineQueue);
      for (const cardId of droppedCardIds) acknowledgeReplayRef.current?.(cardId);
      if (notice) setNotice(notice);
    }, 1000);
    return () => clearTimeout(timer);
  }, [channelStatus, offlineQueue, load]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!shouldFlushQueue(offlineQueue)) return;
      offlineQueue.flush();
      const { notice, droppedCardIds } = drainNotice(offlineQueue);
      for (const cardId of droppedCardIds) acknowledgeReplayRef.current?.(cardId);
      if (notice) setNotice(notice);
    }, 250);
    return () => clearInterval(timer);
  }, [offlineQueue]);
  useEffect(() => {
    if (!queueScope) return;
    persistQueue(window.localStorage, offlineQueue.snapshot(), queueScope);
  }, [queueScope, offlineQueue, cardState]);
  useEffect(() => {
    if (!queueScope) return;
    const persist = () =>
      persistQueue(window.localStorage, offlineQueue.snapshot(), queueScope);
    window.addEventListener("pagehide", persist);
    return () => {
      window.removeEventListener("pagehide", persist);
    };
  }, [offlineQueue, queueScope]);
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
        const created = await repo.create({
          boardId,
          id: cardId,
          listId,
          title: trimmed,
          position,
          userId,
        });
        if (created.updated_at !== undefined) {
          versionsRef.current.set(cardId, created.updated_at);
        }
        retirePendingPosition();
        dispatch({ type: "ack", cardId });
      } catch (err: unknown) {
        retirePendingPosition();
        enqueueWrite({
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
    [boardId, cardState.cards, enqueueWrite],
  );

  const saveCard = useCallback(
    async (
      cardId: CardId,
      patch: SavePatch,
      baseUpdatedAt?: string | null,
    ) => {
      const repo = repositoryRef.current;
      if (!repo) return;
      const base =
        baseUpdatedAt === undefined
          ? (versionsRef.current.get(cardId) ?? null)
          : baseUpdatedAt;
      dispatch({
        type: "optimistic",
        mutation: { kind: "update", cardId, ...patch },
      });
      try {
        const updated = await repo.update(cardId, {
          title: patch.title,
          labels: patch.labels,
          assignee_ids: patch.assignee_ids,
          due_at: patch.due_at,
          baseUpdatedAt: base ?? undefined,
        });
        if (updated.updated_at !== undefined) {
          versionsRef.current.set(cardId, updated.updated_at);
        }
        dispatch({ type: "ack", cardId });
      } catch (err: unknown) {
        enqueueWrite({
          kind: "update",
          cardId,
          title: patch.title,
          labels: patch.labels,
          assignee_ids: patch.assignee_ids,
          due_at: patch.due_at,
          baseUpdatedAt: base ?? undefined,
        });
        setNotice(isNetworkFailure(err) ? "Offline. Edit will sync when you're back." : "Could not save card. Reload to resync.");
      }
    },
    [enqueueWrite],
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
        versionsRef.current.delete(cardId);
        dispatch({ type: "ack", cardId });
      } catch (err: unknown) {
        enqueueWrite({ kind: "delete", cardId });
        setNotice(isNetworkFailure(err) ? "Offline. Delete will sync when you're back." : "Could not delete card. Reload to resync.");
      }
  }, [enqueueWrite]);

  const moveCard = useCallback(
    async (cardId: CardId, listId: ListId, position: number) => {
      const repo = repositoryRef.current;
      if (!repo) return;
      const base = versionsRef.current.get(cardId) ?? null;
      dispatch({
        type: "optimistic",
        mutation: { kind: "move", cardId, listId, position },
      });
      try {
        const moved = await repo.move(
          cardId,
          listId,
          position,
          base ?? undefined,
        );
        if (moved.updated_at !== undefined) {
          versionsRef.current.set(cardId, moved.updated_at);
        }
        dispatch({ type: "ack", cardId });
      } catch (err: unknown) {
        enqueueWrite({
          kind: "move",
          cardId,
          listId,
          position,
          baseUpdatedAt: base ?? undefined,
        });
        setNotice(isNetworkFailure(err) ? "Offline. Move will sync when you're back." : "Could not move card. Reload to resync.");
      }
    },
    [enqueueWrite],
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
            const cards = cardsByList.get(list.id) ?? [];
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
                        setEditing({
                          id: target.id,
                          title: target.title,
                          baseUpdatedAt: target.updated_at ?? null,
                        });
                        startPresenceEditing(target.id);
                      }}
                      onEditChange={(title) =>
                        setEditing((current) =>
                          current && current.id === card.id
                            ? { ...current, title }
                            : current,
                        )
                      }
                      onEditSave={() => {
                        if (!editing || editing.id !== card.id) return;
                        stopPresenceEditing(editing.id);
                        const title = editing.title;
                        setEditing(null);
                        void saveCard(editing.id, { title }, editing.baseUpdatedAt);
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