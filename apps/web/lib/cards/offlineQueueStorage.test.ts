import type { BoardId, CardId, ListId, UserId } from "@teammate/shared";
import { describe, expect, it } from "vitest";

import type { QueuedWrite } from "./offlineQueue";
import {
  OFFLINE_QUEUE_KEY,
  clearOfflineQueues,
  offlineQueueScopeKey,
  readStoredQueue as readQueued,
  writeStoredQueue as writeQueued,
} from "./offlineQueueStorage";

const CARD_ID = "11111111-1111-4111-8111-111111111111" as CardId;
const LIST_ID = "22222222-2222-4222-8222-222222222222" as ListId;
const USER_ID = "33333333-3333-4333-8333-333333333333" as UserId;
const SCOPE = "test-scope";

function put(
  storage: Storage,
  writes: readonly QueuedWrite[],
  queuedAt: number,
): void {
  writeQueued(storage, writes, queuedAt, SCOPE);
}

function read(storage: Storage) {
  return readQueued(storage, SCOPE);
}

const UPDATE = {
  kind: "update" as const,
  cardId: CARD_ID,
  title: "written while offline",
};

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe("queued write base in storage", () => {
  it("round-trips the card base on updates and moves", () => {
    const storage = memoryStorage();
    const writes: QueuedWrite[] = [
      {
        kind: "update",
        cardId: CARD_ID,
        title: "offline edit",
        baseUpdatedAt: "2026-12-16T12:00:00.000Z",
      },
      {
        kind: "move",
        cardId: CARD_ID,
        listId: LIST_ID,
        position: 2,
        baseUpdatedAt: "2026-12-16T12:00:00.000Z",
      },
    ];

    put(storage, writes, 1700000000000);

    expect(read(storage).map((entry) => entry.write)).toEqual(writes);
  });

  it("keeps the enqueue time when the base is unchanged and re-stamps when it changes", () => {
    const storage = memoryStorage();
    const write = (baseUpdatedAt: string): QueuedWrite => ({
      kind: "update",
      cardId: CARD_ID,
      title: "offline edit",
      baseUpdatedAt,
    });

    put(storage, [write("2026-12-16T12:00:00.000Z")], 1000);
    put(storage, [write("2026-12-16T12:00:00.000Z")], 2000);
    expect(read(storage)[0]?.queuedAt).toBe(1000);

    put(storage, [write("2026-12-16T13:00:00.000Z")], 3000);
    expect(read(storage)[0]?.queuedAt).toBe(3000);
  });
});

describe("offline queue storage", () => {
  it("round-trips writes with their original timestamps and order", () => {
    const storage = memoryStorage();
    const writes: QueuedWrite[] = [
      UPDATE,
      {
        kind: "create",
        cardId: CARD_ID,
        listId: LIST_ID,
        title: "a card",
        position: 0,
        userId: USER_ID,
      },
      { kind: "delete", cardId: CARD_ID },
    ];
    const stampedAt = 1700000000000;

    put(storage, writes, stampedAt);

    const restored = read(storage);
    expect(restored).toHaveLength(3);
    expect(restored[0]!.write).toEqual(UPDATE);
    expect(restored[1]!.write).toEqual(writes[1]);
    expect(restored[2]!.write).toEqual({ kind: "delete", cardId: CARD_ID });
    expect(restored.map((e) => e.queuedAt)).toEqual([
      stampedAt,
      stampedAt,
      stampedAt,
    ]);
  });

  it("preserves the timestamp a write already had", () => {
    const storage = memoryStorage();
    const earlier = 1600000000000;

    put(storage, [UPDATE], earlier);
    const restored = read(storage);
    expect(restored[0]!.queuedAt).toBe(earlier);

    put(storage, restored.map((e) => e.write), 1800000000000);
    expect(read(storage)[0]!.queuedAt).toBe(earlier);
  });

  it("returns an empty queue when nothing is stored", () => {
    expect(read(memoryStorage())).toEqual([]);
  });

  it("returns an empty queue instead of throwing on corrupt data", () => {
    const storage = memoryStorage();
    storage.setItem(SCOPE, "{not json at all");
    expect(read(storage)).toEqual([]);

    storage.setItem(SCOPE, JSON.stringify({ nope: true }));
    expect(read(storage)).toEqual([]);
  });

  it("drops malformed entries and keeps the valid ones", () => {
    const storage = memoryStorage();
    storage.setItem(
      SCOPE,
      JSON.stringify([
        { write: UPDATE, queuedAt: 1 },
        { write: { kind: "bogus" }, queuedAt: 2 },
        { write: UPDATE },
        { queuedAt: 3 },
        "not an object",
        { write: { kind: "delete", cardId: "not-a-uuid" }, queuedAt: 4 },
      ]),
    );

    const restored = read(storage);
    expect(restored).toHaveLength(1);
    expect(restored[0]!.write).toEqual(UPDATE);
    expect(restored[0]!.queuedAt).toBe(1);
  });

  it("ignores a timestamp that is not a finite number", () => {
    const storage = memoryStorage();
    storage.setItem(
      OFFLINE_QUEUE_KEY,
      JSON.stringify([{ write: UPDATE, queuedAt: "long ago" }]),
    );
    expect(read(storage)).toEqual([]);
  });

  it("reads back what a cleared queue wrote", () => {
    const storage = memoryStorage();
    put(storage, [UPDATE], 1700000000000);
    put(storage, [], 1700000001000);
    expect(read(storage)).toEqual([]);
  });
});
describe("queued writes with assignees", () => {
  const UPDATE_WITH_ASSIGNEES = {
    kind: "update" as const,
    cardId: CARD_ID,
    assignee_ids: [USER_ID],
  };

  it("round-trips a valid user id", () => {
    const storage = memoryStorage();
    put(storage, [UPDATE_WITH_ASSIGNEES], 1700000000000);

    expect(read(storage)[0]?.write).toEqual(UPDATE_WITH_ASSIGNEES);
  });

  it("drops an entry that holds a non-user id where an assignee belongs", () => {
    const storage = memoryStorage();
    storage.setItem(
      OFFLINE_QUEUE_KEY,
      JSON.stringify([
        {
          write: {
            kind: "update",
            cardId: CARD_ID,
            assignee_ids: ["alice-1"],
          },
          queuedAt: 1,
        },
      ]),
    );

    expect(read(storage)).toEqual([]);
  });
});

describe("queued write scoping", () => {
  const SCOPE_A = offlineQueueScopeKey(USER_ID, "eeeeeeee-9999-9999-9999-999999999999" as BoardId);
  const SCOPE_B = offlineQueueScopeKey(USER_ID, "ffffffff-9999-9999-9999-999999999999" as BoardId);

  it("keeps queues per scope and clears all queues together", () => {
    const storage = memoryStorage();
    writeQueued(storage, [UPDATE], 1, SCOPE_A);
    writeQueued(storage, [UPDATE], 2, SCOPE_B);

    expect(readQueued(storage, SCOPE_A)).toHaveLength(1);
    expect(readQueued(storage, SCOPE_B)).toHaveLength(1);

    clearOfflineQueues(storage);

    expect(readQueued(storage, SCOPE_A)).toEqual([]);
    expect(readQueued(storage, SCOPE_B)).toEqual([]);
  });

  it("ignores the legacy unscoped queue key", () => {
    const storage = memoryStorage();
    storage.setItem(
      OFFLINE_QUEUE_KEY,
      JSON.stringify([{ write: UPDATE, queuedAt: 1 }]),
    );

    expect(readQueued(storage, SCOPE_A)).toEqual([]);
  });

  it("builds a scope key from user and board", () => {
    expect(offlineQueueScopeKey(
      "11111111-1111-4111-8111-111111111111" as UserId,
      "eeeeeeee-9999-9999-9999-999999999999" as BoardId,
    )).toBe(
      `${OFFLINE_QUEUE_KEY}:11111111-1111-4111-8111-111111111111:eeeeeeee-9999-9999-9999-999999999999`,
    );
  });
});
