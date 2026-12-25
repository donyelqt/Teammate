import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { createOfflineQueue } from "@/lib/cards/offlineQueue";
import { writeStoredQueue } from "@/lib/cards/offlineQueueStorage";
import { restoreStoredWrites } from "@/components/board/useBoardCardSync";
import type { CardId, ListId, UserId } from "@teammate/shared";

const CARD_ID = "01a289df-c8e5-a042-956a-f26116c30791" as CardId;
const LIST_ID = "ffffffff-9999-0000-0000-000000000002" as ListId;
const USER_ID = "11111111-2222-3333-4444-555555555555" as UserId;

function memoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  } as unknown as Storage;
}

describe("restore replays a queued write", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("replays a restored write without a manual flush", async () => {
    const storage = memoryStorage();
    let attempts = 0;

    const held = createOfflineQueue({ run: async () => { attempts++; throw new Error("offline"); } });
    held.enqueue({ kind: "create", cardId: CARD_ID, listId: LIST_ID, title: "t", position: 0, userId: USER_ID });
    held.flush();
    await vi.advanceTimersByTimeAsync(0);
    writeStoredQueue(storage, held.snapshot(), Date.now(), "test-scope");

    const restored = createOfflineQueue({ run: async () => { attempts++; } });
    restored.restore(restoreStoredWrites(storage, "test-scope", Date.now(), 24 * 60 * 60 * 1000).fresh);
    await vi.advanceTimersByTimeAsync(0);

    expect(restored.size()).toBe(0);
    expect(attempts).toBe(2);
  });
});
