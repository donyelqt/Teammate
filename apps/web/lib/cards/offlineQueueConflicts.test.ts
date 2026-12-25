import {
  isCardId,
  isListId,
  isUserId,
  type CardId,
  type ListId,
  type UserId,
} from "@teammate/shared";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";
import { restoreStoredWrites } from "@/components/board/useBoardCardSync";
import { createOfflineQueue, type QueuedWrite } from "./offlineQueue";
import { writeStoredQueue } from "./offlineQueueStorage";

function cardId(value: string): CardId {
  if (!isCardId(value)) throw new Error(`invalid card id: ${value}`);
  return value;
}

function listId(value: string): ListId {
  if (!isListId(value)) throw new Error(`invalid list id: ${value}`);
  return value;
}

function userId(value: string): UserId {
  if (!isUserId(value)) throw new Error(`invalid user id: ${value}`);
  return value;
}

const CARD_ID = cardId("11111111-1111-4111-8111-111111111111");
const LIST_ID = listId("22222222-2222-4222-8222-222222222222");
const USER_ID = userId("33333333-3333-4333-8333-333333333333");

type CreateWrite = Extract<QueuedWrite, { kind: "create" }>;
type UpdateWrite = Extract<QueuedWrite, { kind: "update" }>;
type DeleteWrite = Extract<QueuedWrite, { kind: "delete" }>;

function createCard(): CreateWrite {
  return {
    kind: "create",
    cardId: CARD_ID,
    listId: LIST_ID,
    title: "offline card",
    position: 0,
    userId: USER_ID,
  };
}

function updateCard(title: string): UpdateWrite {
  return { kind: "update", cardId: CARD_ID, title };
}

function deleteCard(): DeleteWrite {
  return { kind: "delete", cardId: CARD_ID };
}

function memoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe("offline replay order", () => {
  it("replays create, update, and delete for one card in queue order", async () => {
    const sent: string[] = [];
    const queue = createOfflineQueue({
      run: async (write) => {
        if (write.kind === "create") sent.push(`create:${write.cardId}`);
        else if (write.kind === "update") sent.push(`update:${write.title}`);
        else sent.push(`delete:${write.cardId}`);
      },
    });

    queue.enqueue(createCard());
    queue.enqueue(updateCard("offline edit"));
    queue.enqueue(deleteCard());
    queue.flush();

    await vi.waitFor(() =>
      expect(sent).toEqual([
        `create:${CARD_ID}`,
        "update:offline edit",
        `delete:${CARD_ID}`,
      ]),
    );
    expect(queue.size()).toBe(0);
  });
});

describe("offline conflict handling", () => {
  it("drops a 409 conflict on the first attempt and continues", async () => {
    vi.useFakeTimers();
    try {
      const sent: string[] = [];
      let conflictAttempts = 0;
      const queue = createOfflineQueue({
        run: async (write) => {
          if (write.kind === "update") {
            conflictAttempts += 1;
            throw new ApiError(409, "conflict");
          }
          sent.push(write.kind);
        },
      });

      queue.enqueue(updateCard("stale"));
      queue.enqueue(deleteCard());
      queue.flush();
      await vi.advanceTimersByTimeAsync(0);

      expect(conflictAttempts).toBe(1);
      expect(sent).toEqual(["delete"]);
      expect(queue.size()).toBe(0);
      expect(queue.dropped()).toBe(1);
      expect(queue.takeDropped()).toEqual([CARD_ID]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops a 404 conflict on the first attempt and continues", async () => {
    vi.useFakeTimers();
    try {
      const sent: string[] = [];
      let conflictAttempts = 0;
      const queue = createOfflineQueue({
        run: async (write) => {
          if (write.kind === "update") {
            conflictAttempts += 1;
            throw new ApiError(404, "card gone");
          }
          sent.push(write.kind);
        },
      });

      queue.enqueue(updateCard("missing card"));
      queue.enqueue(deleteCard());
      queue.flush();
      await vi.advanceTimersByTimeAsync(0);

      expect(conflictAttempts).toBe(1);
      expect(sent).toEqual(["delete"]);
      expect(queue.size()).toBe(0);
      expect(queue.dropped()).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("retries a 503 and preserves order", async () => {
    vi.useFakeTimers();
    try {
      const sent: string[] = [];
      let attempts = 0;
      const queue = createOfflineQueue({
        run: async (write) => {
          attempts += 1;
          if (attempts === 1) throw new ApiError(503, "unavailable");
          sent.push(write.kind);
        },
      });

      queue.enqueue(updateCard("retry me"));
      queue.enqueue(deleteCard());
      queue.flush();
      await vi.advanceTimersByTimeAsync(0);
      expect(queue.size()).toBe(2);

      await vi.advanceTimersByTimeAsync(5000);
      await vi.advanceTimersByTimeAsync(0);

      expect(sent).toEqual(["update", "delete"]);
      expect(queue.size()).toBe(0);
      expect(queue.dropped()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("retries a network rejection and preserves order", async () => {
    vi.useFakeTimers();
    try {
      const sent: string[] = [];
      let attempts = 0;
      const queue = createOfflineQueue({
        run: async (write) => {
          attempts += 1;
          if (attempts === 1) throw new TypeError("offline");
          sent.push(write.kind);
        },
      });

      queue.enqueue(updateCard("network"));
      queue.enqueue(deleteCard());
      queue.flush();
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(5000);
      await vi.advanceTimersByTimeAsync(0);

      expect(sent).toEqual(["update", "delete"]);
      expect(queue.size()).toBe(0);
      expect(queue.dropped()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("offline restore", () => {
  it("restores the fresh tail in order and leaves stale writes behind", async () => {
    vi.useFakeTimers();
    try {
      const storage = memoryStorage();
      const now = 1700000000000;
      const staleAt = now - 120000;
      const freshAt = now - 1000;

      writeStoredQueue(storage, [updateCard("stale")], staleAt, "test-scope");
      writeStoredQueue(
        storage,
        [updateCard("stale"), createCard(), deleteCard()],
        freshAt,
        "test-scope",
      );

      const { fresh, stale } = restoreStoredWrites(storage, "test-scope", now, 60000);
      expect(stale).toHaveLength(1);
      const onlyStale = stale[0];
      if (!onlyStale) throw new Error("expected a stale write");
      expect(onlyStale.write).toEqual(updateCard("stale"));
      expect(fresh).toEqual([createCard(), deleteCard()]);

      const sent: string[] = [];
      const queue = createOfflineQueue({
        run: async (write) => {
          sent.push(write.kind);
        },
      });
      queue.restore(fresh);
      await vi.advanceTimersByTimeAsync(0);

      expect(sent).toEqual(["create", "delete"]);
      expect(queue.size()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});