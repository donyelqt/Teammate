import type { CardId, UserId } from "@teammate/shared";
import type { CardPresence } from "@/lib/cards/presenceRepository";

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
