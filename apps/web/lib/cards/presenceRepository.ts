import { isCardId, isUserId, type CardId, type UserId } from "@teammate/shared";

import type { ApiClient } from "@/lib/api/client";

export interface CardPresence {
  card_id: CardId;
  user_id: UserId;
  editor_session: string;
  last_seen: string;
}

export function presencePayloadRow(payload: unknown): unknown {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as { eventType?: string; new?: unknown; old?: unknown };
  if (p.eventType === "DELETE") return p.old;
  return p.new;
}

export function toCardPresence(row: unknown): CardPresence | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  if (!isCardId(r.card_id)) return null;
  if (!isUserId(r.user_id)) return null;
  if (typeof r.editor_session !== "string") return null;
  if (typeof r.last_seen !== "string") return null;
  return {
    card_id: r.card_id,
    user_id: r.user_id,
    editor_session: r.editor_session,
    last_seen: r.last_seen,
  };
}

interface PresenceRepository {
  upsert(cardId: CardId, editorSession: string): Promise<void>;
  delete(cardId: CardId, editorSession: string): Promise<void>;
}

/**
 * Presence writes over the FastAPI backend. Live updates still arrive via the
 * Supabase Realtime channel (the backend writes the same `card_presence` rows).
 */
export function createPresenceRepository(api: ApiClient): PresenceRepository {
  return {
    async upsert(cardId: CardId, editorSession: string): Promise<void> {
      await api.putVoid(
        `/api/v1/presence/${cardId}`,
        { editor_session: editorSession },
      );
    },
    async delete(cardId: CardId, editorSession: string): Promise<void> {
      await api.delete(
        `/api/v1/presence/${cardId}?editor_session=${encodeURIComponent(editorSession)}`,
      );
    },
  };
}