import type { CardId, UserId } from "@teammate/shared";
import type { CardPresence } from "@/lib/cards/presenceRepository";

/**
 * A presence row is one editor session on one card. The database keys it on
 * (card_id, user_id, editor_session), so the client state uses the same key.
 *
 * Keying on the card alone would let the newest session erase the sessions
 * already editing the same card, which is the case the composite primary key
 * was added to support.
 *
 * A Map keys on the card id directly, so no cast is needed to read a card's
 * sessions back.
 */
export type PresenceState = Map<CardId, CardPresence[]>;

export function emptyPresenceState(): PresenceState {
  return new Map();
}

function isSameSession(
  entry: CardPresence,
  cardId: CardId,
  userId: UserId,
  editorSession: string,
): boolean {
  return (
    entry.card_id === cardId &&
    entry.user_id === userId &&
    entry.editor_session === editorSession
  );
}

/**
 * Add or replace one editor session on a card. Other sessions on the same
 * card stay in state.
 */
export function upsertPresence(
  state: PresenceState,
  entry: CardPresence,
): PresenceState {
  const next = new Map(state);
  const current = next.get(entry.card_id) ?? [];
  next.set(entry.card_id, [
    entry,
    ...current.filter(
      (p) =>
        !(
          p.user_id === entry.user_id &&
          p.editor_session === entry.editor_session
        ),
    ),
  ]);
  return next;
}

/**
 * Remove one editor session from a card. Other sessions on the same card
 * stay in state.
 */
export function removePresence(
  state: PresenceState,
  cardId: CardId,
  userId: UserId,
  editorSession: string,
): PresenceState {
  const current = state.get(cardId);
  if (!current) return state;
  const next = current.filter(
    (p) => !isSameSession(p, cardId, userId, editorSession),
  );
  if (next.length === current.length) return state;
  const updated = new Map(state);
  if (next.length === 0) {
    updated.delete(cardId);
  } else {
    updated.set(cardId, next);
  }
  return updated;
}

/**
 * Drop rows whose last heartbeat is older than the cutoff.
 */
export function prunePresence(
  state: PresenceState,
  cutoff: number,
): PresenceState {
  const next = new Map<CardId, CardPresence[]>();
  for (const [cardId, entries] of state) {
    const kept = entries.filter(
      (p) => new Date(p.last_seen).getTime() > cutoff,
    );
    if (kept.length > 0) next.set(cardId, kept);
  }
  return next;
}
