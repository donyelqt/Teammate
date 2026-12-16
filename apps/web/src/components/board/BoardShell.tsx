"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ulid, ulidToUUID } from "ulid";
import { z } from "zod";
import type { BoardId, CardId, ListId, UserId } from "@teammate/shared";
import { isBoardId, isListId, isUserId } from "@teammate/shared";

import {
  useRealtimeChannel,
  type RealtimeCardEvent,
} from "@/lib/realtime/useRealtimeChannel";
import {
  createCardState,
  cardReducer,
  isPending,
  type Card,
} from "@/lib/cards/cardReducer";
import { createCardRepository, toCard } from "@/lib/cards/cardRepository";
import { createOfflineQueue, type QueuedWrite } from "@/lib/cards/offlineQueue";
import {
  OFFLINE_QUEUE_KEY,
  partitionStaleWrites,
  readStoredQueue,
  writeStoredQueue,
} from "@/lib/cards/offlineQueueStorage";
import { createClient } from "@/lib/supabase/client";
import { CardItem } from "@/components/card/Card";
import { AddCard } from "@/components/card/AddCard";
import { BoardEmpty, BoardError, BoardLoading } from "./BoardStatus";
import { BoardHeader } from "./BoardHeader";
import {
  createCommentRepository,
  toComment,
  type CardComment,
} from "@/lib/cards/commentRepository";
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
  assignee_ids?: CardId[] | undefined;
  due_at?: string | null | undefined;
};

const ListSchema = z.object({
  id: z.string(),
  name: z.string(),
  position: z.number(),
});

/** A queued write older than this is discarded rather than replayed. */
const STALE_WRITE_MS = 24 * 60 * 60 * 1000;

interface BoardList {
  id: ListId;
  name: string;
  position: number;
}

function sortLists(lists: BoardList[]): BoardList[] {
  return lists.slice().sort((a, b) => a.position - b.position);
}

export function BoardShell({ boardId }: { boardId: string }) {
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
  const [editingCardId, setEditingCardId] = useState<CardId | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [_dragOverCardId, setDragOverCardId] = useState<CardId | null>(null);
  const draggedCardIdRef = useRef<CardId | null>(null);

  const listIdsRef = useRef<ListId[]>([]);
  const repositoryRef = useRef<ReturnType<typeof createCardRepository> | null>(
    null,
  );
  const userIdRef = useRef<UserId | null>(null);
  const offlineQueue = useRef(
    createOfflineQueue({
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
  const [commentsByCard, setCommentsByCard] = useState<Record<string, CardComment[]>>({});
  const [boardName, setBoardName] = useState("Board");
  const [boardWorkspaceId, setBoardWorkspaceId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    repositoryRef.current = createCardRepository(supabase);

    // Writes queued in a previous tab survive in storage. Replay the ones
    // still recent; anything older than a day cannot be trusted to not
    // clobber newer server state, so it is reported and discarded.
    const stored = readStoredQueue(window.localStorage);
    if (stored.length > 0) {
      const { fresh, stale } = partitionStaleWrites(
        stored,
        Date.now(),
        STALE_WRITE_MS,
      );
      if (fresh.length > 0) offlineQueue.restore(fresh.map((e) => e.write));
      if (stale.length > 0) {
        setNotice(
          `${stale.length} offline ${stale.length === 1 ? "edit was" : "edits were"} too old to replay and ${stale.length === 1 ? "was" : "were"} dropped.`,
        );
      }
      writeStoredQueue(window.localStorage, offlineQueue.snapshot(), Date.now());
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (token) {
      try {
        const parts = token.split(".");
        const payload = parts[1]!;
        if (!payload) throw new Error("no payload");
        const sub = JSON.parse(
          atob(payload.replace(/-/g, "+").replace(/_/g, "/")),
        ).sub;
        if (sub && isUserId(sub)) {
          userIdRef.current = sub;
        }
      } catch {
        // A malformed token leaves userIdRef unset, so writes fail with the
        // RLS error rather than being attributed to a stale identity.
      }
    }

    const { data: listRows, error: listError } = await supabase
      .from("lists")
      .select("id, name, position")
      .eq("board_id", boardId);
    if (listError) throw new Error(listError.message);

    const parsedLists = (listRows ?? []).map((row) => {
      const parsed = ListSchema.parse(row);
      if (!isListId(parsed.id)) throw new Error("invalid list id");
      return { id: parsed.id, name: parsed.name, position: parsed.position };
    });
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
    if (boardRow && typeof boardRow.workspace_id === "string") {
      setBoardWorkspaceId(boardRow.workspace_id);
    }
    const ids = sortedLists.map((l) => l.id);
    listIdsRef.current = ids;

    const cards = await repositoryRef.current.list(ids);
    dispatch({ type: "hydrate", cards });
  }, [boardId, offlineQueue]);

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
    const card = toCard(event.card);
    if (!card) return;
    if (!listIdsRef.current.includes(card.list_id)) return;
    dispatch({ type: "remoteUpsert", card });
  }, []);

  const boardIdValue = isBoardId(boardId) ? boardId : (boardId as BoardId);
  const { status: channelStatus } = useRealtimeChannel(boardIdValue, {
    onEvent: handleEvent,
    listIds: listIdsRef.current,
  });
  const reconnectedRef = useRef(false);
  useEffect(() => {
    if (channelStatus === "error") {
      reconnectedRef.current = true;
      return;
    }
    if (channelStatus !== "subscribed") return;
    if (!reconnectedRef.current) return;
    reconnectedRef.current = false;
    offlineQueue.flush();
  }, [channelStatus, offlineQueue]);
// A drop only becomes visible after the replay finishes, so read the
  // queue's counter inside the timer instead of in the same effect.
  // offlineQueue is a ref-owned singleton, so its identity never changes.
  useEffect(() => {
    if (channelStatus !== "subscribed") return;
    if (!reconnectedRef.current) return;
    const timer = setTimeout(() => {
      if (offlineQueue.takeDropped() > 0) {
        setNotice("Some offline edits did not reach the server and were dropped.");
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [channelStatus, offlineQueue]);
  // Queued writes are re-attempted whenever the browser reports being
  // online. A low-frequency watcher covers the case the realtime channel
  // cannot: it can stay "subscribed" across a dropped connection, so no
  // channel-status transition would ever fire a flush. The watcher does
  // nothing while the queue is empty.
  useEffect(() => {
    if (offlineQueue.size() === 0) return;
    const timer = setInterval(() => {
      if (navigator.onLine) offlineQueue.flush();
    }, 1500);
    return () => clearInterval(timer);
  }, [notice, offlineQueue]);
  // Mirror the queue into storage so a reload or a closed tab does not
  // lose writes that never reached the server. An empty queue clears it.
  useEffect(() => {
    const writes = offlineQueue.snapshot();
    if (writes.length === 0) {
      try {
        window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
      } catch {
        // Storage being unavailable only costs persistence, never data.
      }
      return;
    }
    writeStoredQueue(window.localStorage, writes, Date.now());
  }, [notice, offlineQueue, cardState]);
  // Persist the restored queue before any tab left open can unload.
  useEffect(() => {
    const persist = () => {
      const writes = offlineQueue.snapshot();
      if (writes.length === 0) {
        try {
          window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
        } catch {
          // Nothing to do; persistence is best-effort.
        }
        return;
      }
      writeStoredQueue(window.localStorage, writes, Date.now());
    };
    window.addEventListener("pagehide", persist);
    return () => window.removeEventListener("pagehide", persist);
  }, [offlineQueue]);
  const {
    presenceByCard,
    startEditing: startPresenceEditing,
    stopEditing: stopPresenceEditing,
  } = usePresence({ boardId: boardIdValue });

  const loadComments = useCallback(async (cardId: string) => {
    const supabase = createClient();
    const repo = createCommentRepository(supabase);
    try {
      const comments = await repo.list(cardId);
      setCommentsByCard((prev) => ({ ...prev, [cardId]: comments }));
    } catch {
      // A failed read is retried by the realtime comment subscription.
    }
  }, []);

  const onAddComment = useCallback(
    (cardId: string, body: string) => {
      const userId = userIdRef.current;
      if (!userId) return;
      const tempId = ulid();
      const optimistic: CardComment = {
        id: tempId,
        card_id: cardId,
        author_id: userId,
        body,
        created_at: new Date().toISOString(),
      };
      setCommentsByCard((prev) => ({
        ...prev,
        [cardId]: [...(prev[cardId] ?? []), optimistic],
      }));
      const supabase = createClient();
      const repo = createCommentRepository(supabase);
      void repo
        .create(cardId, body, userId)
        .then((created) => {
          setCommentsByCard((prev) => ({
            ...prev,
            [cardId]: (prev[cardId] ?? []).map((c) =>
              c.id === tempId ? created : c,
            ),
          }));
        })
        .catch(() => {
          setCommentsByCard((prev) => ({
            ...prev,
            [cardId]: (prev[cardId] ?? []).filter((c) => c.id !== tempId),
          }));
        });
    },
    [],
  );

  const onDeleteComment = useCallback(
    (cardId: string, commentId: string) => {
      setCommentsByCard((prev) => ({
        ...prev,
        [cardId]: (prev[cardId] ?? []).filter((c) => c.id !== commentId),
      }));
      const supabase = createClient();
      const repo = createCommentRepository(supabase);
      void repo.delete(commentId).catch(() => {
        void loadComments(cardId);
      });
    },
    [loadComments],
  );

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("comments-realtime")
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
          setCommentsByCard((prev) => ({
            ...prev,
            [comment.card_id]: [
              ...(prev[comment.card_id] ?? []),
              comment,
            ],
          }));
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
          const oldRow = payload.old as { id?: unknown } | undefined;
          if (!oldRow || typeof oldRow.id !== "string") return;
          const commentId = oldRow.id;
          setCommentsByCard((prev) => {
            const next: Record<string, CardComment[]> = {};
            for (const [cid, comments] of Object.entries(prev)) {
              next[cid] = comments.filter((c) => c.id !== commentId);
            }
            return next;
          });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);


  const createCard = useCallback(
    async (listId: ListId, title: string) => {
      const trimmed = title.trim();
      const repo = repositoryRef.current;
      const userId = userIdRef.current;
      if (!trimmed || !repo || !userId) return;

      const cardId = ulidToUUID(ulid()).toLowerCase() as CardId;
      const position =
        cardState.cards.filter((c) => c.list_id === listId).length > 0
          ? Math.max(
              ...cardState.cards
                .filter((c) => c.list_id === listId)
                .map((c) => c.position),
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

      try {
        await repo.create({
          id: cardId,
          listId,
          title: trimmed,
          position,
          userId,
        });
        dispatch({ type: "ack", cardId });
      } catch (err: unknown) {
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
    (cardId: string, labels: string[]) => {
      void saveCard(cardId as CardId, { labels });
    },
    [saveCard],
  );

  const onEditAssignees = useCallback(
    (cardId: string, assignee_ids: string[]) => {
      void saveCard(cardId as CardId, { assignee_ids: assignee_ids as CardId[] });
    },
    [saveCard],
  );

  const onEditDueDate = useCallback(
    (cardId: string, due_at: string | null) => {
      void saveCard(cardId as CardId, { due_at });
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
    setAddingToListId(null);
    setEditingCardId(null);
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
                      editing={editingCardId === card.id}
                      editTitle={editTitle}
                      isPending={isPending(cardState, card.id)}
                      isDraggingOver={_dragOverCardId === card.id}
                      presence={(
                        (presenceByCard[card.id] ?? []).filter(
                          (p: CardPresence) => p.user_id !== userIdRef.current,
                        ).map((p: CardPresence) => p.user_id.slice(0, 8))
                      )}
                      onEditStart={(target) => {
                        setEditingCardId(target.id);
                        setEditTitle(target.title);
                        startPresenceEditing(target.id);
                      }}
                      onEditChange={setEditTitle}
                      onEditSave={() => {
                        if (editingCardId) {
                          stopPresenceEditing(editingCardId);
                          void saveCard(editingCardId, { title: editTitle });
                        }
                      }}
                      onEditCancel={() => {
                        if (editingCardId) {
                          stopPresenceEditing(editingCardId);
                        }
                        setEditingCardId(null);
                      }}
                      onEditLabels={(cardId: string, labels: string[]) =>
                        void onEditLabels(cardId, labels)
                      }
                      onEditAssignees={(cardId: string, assignee_ids: string[]) =>
                        void onEditAssignees(cardId, assignee_ids)
                      }
                      onEditDueDate={(cardId: string, due_at: string | null) =>
                        void onEditDueDate(cardId, due_at)
                      }
                      onDelete={(target) => void deleteCard(target.id)}
                      onDragStart={(id) => {
                        draggedCardIdRef.current = id as CardId;
                      }}
                      onDragOver={(draggedCardId: string) => {
                        setDragOverCardId(
                          card.id === draggedCardId ? null : card.id,
                        );
                      }}
                      onDragLeave={() => setDragOverCardId(null)}
                      onDrop={(draggedCardId: string) => {
                        const targetId = card.id;
                        if (draggedCardId && draggedCardId !== targetId) {
                          const draggedCard = cardState.cards.find(
                            (c) => c.id === draggedCardId,
                          );
                          const targetCard = cardState.cards.find(
                            (c) => c.id === targetId,
                          );
                          if (draggedCard && targetCard) {
                            void moveCard(
                              draggedCardId as CardId,
                              targetCard.list_id,
                              targetCard.position,
                            );
                          }
                        }
                      }}
                      comments={commentsByCard[card.id] ?? []}
                      currentUserId={userIdRef.current}
                      onAddComment={(body: string) =>
                        void onAddComment(card.id, body)
                      }
                      onDeleteComment={(commentId: string) =>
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
                      setAddingToListId(null);
                      const title = addTitle;
                      setAddTitle("");
                      if (target) {
                        void createCard(target, title);
                      }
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