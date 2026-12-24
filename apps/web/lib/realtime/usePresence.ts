import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { resolveJwtUserId } from "@/lib/auth/jwtIdentity";
import { createAuthedApiClient } from "@/lib/api/sessionClient";
import {
  createPresenceRepository,
  presencePayloadRow,
  toCardPresence,
} from "@/lib/cards/presenceRepository";
import {
  emptyPresenceState,
  prunePresence,
  removePresence,
  upsertPresence,
  type PresenceState,
} from "@/lib/realtime/presenceState";

export type { CardPresence } from "@/lib/cards/presenceRepository";
import type { BoardId, CardId, UserId } from "@teammate/shared";

interface UsePresenceOptions {
  boardId: BoardId;
  intervalMs?: number;
  ttlMs?: number;
  cardIds?: readonly CardId[];
}

interface UsePresenceResult {
  presenceByCard: PresenceState;
  startEditing: (cardId: CardId) => void;
  stopEditing: (cardId: CardId) => void;
}

type PresenceRepositoryRef = ReturnType<
  typeof createPresenceRepository
>;

export function pruneEditing(
  editing: Set<CardId>,
  cardIds: readonly CardId[] | undefined,
): Set<CardId> {
  if (!cardIds) return editing;
  const visible = new Set<CardId>();
  for (const cid of editing) {
    if (cardIds.includes(cid)) visible.add(cid);
  }
  return visible;
}

export function usePresence(
  options: UsePresenceOptions,
): UsePresenceResult {
  const { boardId, intervalMs = 30000, ttlMs = 120000, cardIds } = options;

  const [presenceByCard, setPresenceByCard] = useState<PresenceState>(
    emptyPresenceState,
  );

  const editingRef = useRef<Set<CardId>>(new Set());
  const userIdRef = useRef<UserId | null>(null);
  const sessionRef = useRef<string>("");
  const repoRef = useRef<PresenceRepositoryRef | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const supabase = createClient();
    repoRef.current = createPresenceRepository(createAuthedApiClient(supabase));

    supabase.auth.getSession().then(({ data }) => {
      const token = data?.session?.access_token;
      if (token) {
        const userId = resolveJwtUserId(token);
        if (userId) {
          userIdRef.current = userId;
        }
      }
      sessionRef.current = crypto.randomUUID();
    });
  }, []);

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    const channel = supabase.channel("presence:" + boardId);

    channel
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "card_presence",
          filter: "board_id=eq." + boardId,
        },
        (payload: unknown) => {
          // In-flight deliveries still land after cleanup removes the
          // channel, so the flag is what actually stops the state update.
          if (!active) return;
          const event = payload as {
            eventType?: string;
            new?: unknown;
            old?: unknown;
          };
          const row = presencePayloadRow(payload);
          const entry = toCardPresence(row);
          if (!entry) return;
          setPresenceByCard((prev) => {
            if (event.eventType === "DELETE") {
              return removePresence(
                prev,
                entry.card_id,
                entry.user_id,
                entry.editor_session,
              );
            }
            return upsertPresence(prev, entry);
          });
        },
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [boardId]);

  useEffect(() => {
    let active = true;
    const prune = () => {
      // The interval can fire after unmount, and the state update would land
      // on an unmounted component.
      if (!active) return;
      const cutoff = Date.now() - ttlMs;
      setPresenceByCard((prev) => prunePresence(prev, cutoff));
    };
    const id = setInterval(prune, Math.min(ttlMs, 60000));
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [ttlMs]);

  // Keep the latest card list in a ref so the interval stays stable on
  // intervalMs but still prunes against the current cards on every tick.
  const cardIdsRef = useRef(cardIds);
  cardIdsRef.current = cardIds;

  useEffect(() => {
    const tick = async () => {
      const repo = repoRef.current;
      const userId = userIdRef.current;
      const session = sessionRef.current;
      if (!repo || !userId || !session) return;
      editingRef.current = pruneEditing(editingRef.current, cardIdsRef.current);
      for (const cid of editingRef.current) {
        try {
          await repo.upsert(cid, session);
        } catch {
        }
      }
    };
    const id = setInterval(tick, intervalMs);
    timerRef.current = id;
    return () => {
      clearInterval(id);
    };
  }, [intervalMs]);

  const startEditing = (cardId: CardId) => {
    editingRef.current.add(cardId);
    const repo = repoRef.current;
    const userId = userIdRef.current;
    const session = sessionRef.current;
    if (repo && userId && session) {
      void repo.upsert(cardId, session).catch(() => {});
    }
  };

  const stopEditing = (cardId: CardId) => {
    editingRef.current.delete(cardId);
    const repo = repoRef.current;
    const session = sessionRef.current;
    const userId = userIdRef.current;
    if (repo && session) {
      void repo.delete(cardId, session).catch(() => {});
    }
    // Remove only this session's row. Another editor on the same card keeps
    // editing, and its presence must stay on screen.
    if (userId && session) {
      setPresenceByCard((prev) =>
        removePresence(prev, cardId, userId, session),
      );
    }
  };

  // Cleanup on unmount: delete our session's rows, unsubscribe
  useEffect(() => {
    const editing = editingRef.current;
    return () => {
      const repo = repoRef.current;
      const session = sessionRef.current;
      if (repo && session) {
        for (const cid of editing) {
          void repo.delete(cid, session).catch(() => {});
        }
      }
    };
  }, []);

  return { presenceByCard, startEditing, stopEditing };
}