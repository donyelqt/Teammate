import type { SupabaseClient } from "@supabase/supabase-js";

import { isCardId, isUserId, type CardId, type UserId } from "@teammate/shared";

export interface CardPresence {
  card_id: CardId;
  user_id: UserId;
  editor_session: string;
  last_seen: string;
}

/**
 * Select the row a realtime presence payload carries.
 *
 * The realtime transport initializes `new: {}` and only fills `old` for
 * DELETE payloads, so `new ?? old` never falls back: DELETE must read
 * `old`. INSERT/UPDATE carry the new row in `new`.
 */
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
  upsert(cardId: CardId, userId: UserId, editorSession: string): Promise<void>;
  delete(cardId: CardId, editorSession: string): Promise<void>;
}

export function createPresenceRepository(
  client: SupabaseClient,
): PresenceRepository {
  return {
    async upsert(
      cardId: CardId,
      userId: UserId,
      editorSession: string,
    ): Promise<void> {
      const { error } = await client
        .from("card_presence")
        .upsert(
          {
            card_id: cardId,
            user_id: userId,
            editor_session: editorSession,
            last_seen: new Date().toISOString(),
          },
          { onConflict: "card_id,user_id,editor_session" },
        );
      if (error) throw new Error(error.message);
    },

    async delete(cardId: CardId, editorSession: string): Promise<void> {
      const { error } = await client
        .from("card_presence")
        .delete()
        .eq("card_id", cardId)
        .eq("editor_session", editorSession);
      if (error) throw new Error(error.message);
    },

  };
}