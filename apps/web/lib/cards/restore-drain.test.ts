import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { createOfflineQueue } from "@/lib/cards/offlineQueue";
import { writeStoredQueue, readStoredQueue } from "@/lib/cards/offlineQueueStorage";

const C1 = "01a289df-c8e5-a042-956a-f26116c30791";
const L1 = "ffffffff-9999-0000-0000-000000000002";
const U1 = "11111111-2222-3333-4444-555555555555";

describe("restore replays a queued write", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("replays a restored write without a manual flush", async () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    } as unknown as Storage;

    let attempts = 0;
    const held = createOfflineQueue({ run: async () => { attempts++; throw new Error("offline"); } });
    held.enqueue({ kind: "create", cardId: C1, listId: L1, title: "t", position: 0, userId: U1 });
    held.flush();
    await vi.advanceTimersByTimeAsync(0);
    writeStoredQueue(storage, held.snapshot(), Date.now());

    const restored = createOfflineQueue({ run: async () => { attempts++; } });
    restored.restore(readStoredQueue(storage));
    await vi.advanceTimersByTimeAsync(0);

    expect(restored.size()).toBe(0);
    expect(attempts).toBe(2);
  });
});
