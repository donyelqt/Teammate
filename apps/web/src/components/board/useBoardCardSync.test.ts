// @vitest-environment jsdom

import type { CardId, UserId } from "@teammate/shared";
import { isCardId, isUserId } from "@teammate/shared";
import { describe, expect, it } from "vitest";

import {
  buildStaleNotice,
  reconnectOutcome,
  restoreStoredWrites,
  resolveJwtUserId,
  type StoredWriteEntry,
} from "./useBoardCardSync";

function toCardId(raw: string): CardId {
  if (!isCardId(raw)) throw new Error("invalid card id");
  return raw as CardId;
}

function toUserId(raw: string): UserId {
  if (!isUserId(raw)) throw new Error("invalid user id");
  return raw as UserId;
}

const CARD_ID = toCardId("aaaaaaaa-0000-4000-8000-000000000001");
const STALE_CARD_ID = toCardId("bbbbbbbb-0000-4000-8000-000000000002");
const USER_ID = toUserId("cccccccc-0000-4000-8000-000000000003");

function entry(cardId: CardId, queuedAt: number): StoredWriteEntry {
  return { write: { kind: "delete", cardId }, queuedAt };
}

describe("restoreStoredWrites", () => {
  const now = 1_000_000;
  const staleMs = 1000;

  function storageWith(entries: readonly StoredWriteEntry[]): Storage {
    const data = new Map<string, string>();
    data.set("offline-card-queue", JSON.stringify(entries));
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
      clear: () => data.clear(),
      key: () => null,
      length: 0,
    } as unknown as Storage;
  }

  it("splits queued writes into fresh and stale by age", () => {
    const storage = storageWith([
      entry(CARD_ID, now - 500),
      entry(STALE_CARD_ID, now - 5000),
    ]);

    const result = restoreStoredWrites(storage, now, staleMs);

    expect(result.fresh).toHaveLength(1);
    expect(result.stale).toHaveLength(1);
  });

  it("returns both lists empty when nothing is stored", () => {
    const storage = storageWith([]);

    const result = restoreStoredWrites(storage, now, staleMs);

    expect(result.fresh).toEqual([]);
    expect(result.stale).toEqual([]);
  });

  it("keeps an entry that is exactly at the age limit as fresh", () => {
    const storage = storageWith([entry(CARD_ID, now - staleMs)]);

    const result = restoreStoredWrites(storage, now, staleMs);

    expect(result.fresh).toHaveLength(1);
    expect(result.stale).toHaveLength(0);
  });
});

describe("buildStaleNotice", () => {
  it("uses the singular form for one dropped write", () => {
    expect(buildStaleNotice(1)).toBe(
      "1 offline edit was too old to replay and was dropped.",
    );
  });

  it("uses the plural form for several dropped writes", () => {
    expect(buildStaleNotice(3)).toBe(
      "3 offline edits were too old to replay and were dropped.",
    );
  });
});

describe("resolveJwtUserId", () => {
  function tokenWith(sub: unknown): string {
    const payload = Buffer.from(JSON.stringify({ sub })).toString("base64url");
    return `header.${payload}.signature`;
  }

  it("returns the sub claim for a well-formed token", () => {
    expect(resolveJwtUserId(tokenWith(USER_ID))).toBe(USER_ID);
  });

  it("returns null when the sub claim is not a branded user id", () => {
    expect(resolveJwtUserId(tokenWith("not-a-uuid"))).toBeNull();
  });

  it("returns null when the payload has no sub claim", () => {
    expect(resolveJwtUserId(tokenWith(undefined))).toBeNull();
  });

  it("returns null for a malformed token", () => {
    expect(resolveJwtUserId("not-a-token")).toBeNull();
    expect(resolveJwtUserId("")).toBeNull();
  });
});

describe("reconnectOutcome", () => {
  it("reports a reconnect when the channel recovers after an error", () => {
    expect(reconnectOutcome("subscribed", true, 0)).toEqual({
      flush: true,
      dropped: 0,
    });
  });

  it("reports the dropped count on the same reconnect that flushes", () => {
    expect(reconnectOutcome("subscribed", true, 3)).toEqual({
      flush: true,
      dropped: 3,
    });
  });

  it("does not flush or report when the channel did not reconnect", () => {
    expect(reconnectOutcome("subscribed", false, 2)).toBeNull();
  });

  it("does not flush while the channel is still connecting", () => {
    expect(reconnectOutcome("subscribing", true, 0)).toBeNull();
    expect(reconnectOutcome("idle", true, 0)).toBeNull();
  });

  it("latches a reconnect when the channel errors", () => {
    expect(reconnectOutcome("error", false, 0)).toEqual({
      flush: false,
      dropped: 0,
    });
  });
});