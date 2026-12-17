import { describe, expect, it } from "vitest";
import type { CardId, UserId } from "@teammate/shared";
import { isCardId, isUserId } from "@teammate/shared";

import type { CardPresence } from "@/lib/cards/presenceRepository";
import {
  emptyPresenceState,
  prunePresence,
  removePresence,
  upsertPresence,
  type PresenceState,
} from "./presenceState";

function toCardId(raw: string): CardId {
  if (!isCardId(raw)) throw new Error("invalid card id");
  return raw;
}

function toUserId(raw: string): UserId {
  if (!isUserId(raw)) throw new Error("invalid user id");
  return raw;
}

const CARD = toCardId("aaaaaaaa-1111-4111-8111-111111111111");
const USER_A = toUserId("aaaaaaaa-1111-4111-8111-111111111111");
const USER_B = toUserId("bbbbbbbb-2222-4222-8222-222222222222");

function entry(
  userId: UserId,
  editorSession: string,
  lastSeen = "2026-12-18T00:00:00.000Z",
): CardPresence {
  return {
    card_id: CARD,
    user_id: userId,
    editor_session: editorSession,
    last_seen: lastSeen,
  };
}

function entriesOf(state: PresenceState, cardId: CardId): CardPresence[] {
  return state.get(cardId) ?? [];
}

describe("upsertPresence", () => {
  it("adds a session to a card", () => {
    const state = upsertPresence(emptyPresenceState(), entry(USER_A, "session-1"));
    expect(entriesOf(state, CARD)).toHaveLength(1);
  });

  it("keeps two editors on the same card", () => {
    let state = upsertPresence(emptyPresenceState(), entry(USER_A, "session-1"));
    state = upsertPresence(state, entry(USER_B, "session-2"));
    expect(entriesOf(state, CARD)).toHaveLength(2);
  });

  it("replaces a heartbeat from the same session instead of duplicating it", () => {
    let state = upsertPresence(emptyPresenceState(), entry(USER_A, "session-1"));
    state = upsertPresence(
      state,
      entry(USER_A, "session-1", "2026-12-18T00:01:00.000Z"),
    );
    const entries = entriesOf(state, CARD);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.last_seen).toBe("2026-12-18T00:01:00.000Z");
  });

  it("does not mutate the state it was given", () => {
    const before = upsertPresence(
      emptyPresenceState(),
      entry(USER_A, "session-1"),
    );
    upsertPresence(before, entry(USER_B, "session-2"));
    expect(entriesOf(before, CARD)).toHaveLength(1);
  });
});

describe("removePresence", () => {
  it("removes one session and keeps the other editor", () => {
    let state = upsertPresence(emptyPresenceState(), entry(USER_A, "session-1"));
    state = upsertPresence(state, entry(USER_B, "session-2"));
    state = removePresence(state, CARD, USER_A, "session-1");
    const entries = entriesOf(state, CARD);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.user_id).toBe(USER_B);
  });

  it("drops the card entry when the last editor leaves", () => {
    const state = upsertPresence(
      emptyPresenceState(),
      entry(USER_A, "session-1"),
    );
    const next = removePresence(state, CARD, USER_A, "session-1");
    expect(next.get(CARD)).toBeUndefined();
  });

  it("leaves state untouched when the session is not present", () => {
    const state = upsertPresence(
      emptyPresenceState(),
      entry(USER_A, "session-1"),
    );
    const next = removePresence(state, CARD, USER_B, "session-2");
    expect(next).toBe(state);
  });
});

describe("prunePresence", () => {
  it("drops rows older than the cutoff", () => {
    const state = new Map<CardId, CardPresence[]>([
      [
        CARD,
        [
          entry(USER_A, "session-1", "2026-12-18T00:00:00.000Z"),
          entry(USER_B, "session-2", "2026-12-18T02:00:00.000Z"),
        ],
      ],
    ]);
    const cutoff = new Date("2026-12-18T01:00:00.000Z").getTime();
    const next = prunePresence(state, cutoff);
    const entries = entriesOf(next, CARD);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.user_id).toBe(USER_B);
  });

  it("drops the card entry when every row is stale", () => {
    const state = new Map<CardId, CardPresence[]>([
      [CARD, [entry(USER_A, "session-1", "2026-12-18T00:00:00.000Z")]],
    ]);
    const cutoff = new Date("2026-12-19T00:00:00.000Z").getTime();
    expect(prunePresence(state, cutoff).get(CARD)).toBeUndefined();
  });
});
