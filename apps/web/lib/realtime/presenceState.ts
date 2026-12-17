import type { CardId, UserId } from "@teammate/shared";
import type { CardPresence } from "@/lib/cards/presenceRepository";

export type PresenceState = Record<CardId, CardPresence[]>;

/**
 * A presence row is one editor session on one card. The database keys it on
 * (card_id, user_id, editor_session), so the client state uses the same key.
 *
 * Keying on the card alone would let the newest session erase the sessions
 * already editing the same card, which is the case the composite primary key
 * was added to support.
 */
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

function withoutEmpty(
  state: PresenceState,
  cardId: CardId,
): PresenceState {
  const next = { ...state };
  const remaining = next[cardId];
  if (!remaining || remaining.length === 0) {
    delete next[cardId];
  }
  return next;
}

/**
 * Add or replace one editor session on a card. Other sessions on the same
 * card stay in state.
 */
export function upsertPresence(
  state: PresenceState,
  entry: CardPresence,
): PresenceState {
  const current = state[entry.card_id] ?? [];
  const next = [
    entry,
    ...current.filter(
      (p) =>
        !(
          p.user_id === entry.user_id &&
          p.editor_session === entry.editor_session
        ),
    ),
  ];
  return { ...state, [entry.card_id]: next };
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
  const current = state[cardId];
  if (!current) return state;
  const next = current.filter(
    (p) => !isSameSession(p, cardId, userId, editorSession),
  );
  if (next.length === current.length) return state;
  return withoutEmpty({ ...state, [cardId]: next }, cardId);
}

/**
 * Drop rows whose last heartbeat is older than the cutoff.
 */
export function prunePresence(
  state: PresenceState,
  cutoff: number,
): PresenceState {
  const next: PresenceState = {};
  for (const cardId of Object.keys(state) as CardId[]) {
    const entries = state[cardId];
    if (!entries) continue;
    const kept = entries.filter(
      (p) => new Date(p.last_seen).getTime() > cutoff,
    );
    if (kept.length > 0) next[cardId] = kept;
  }
  return next;
}
