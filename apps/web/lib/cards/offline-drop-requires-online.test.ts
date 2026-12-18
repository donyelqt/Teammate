import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { createOfflineQueue } from "@/lib/cards/offlineQueue";

const C1 = "01a289df-c8e5-a042-956a-f26116c30791" as import("@teammate/shared").CardId;
const L1 = "ffffffff-9999-0000-0000-000000000002" as import("@teammate/shared").ListId;
const U1 = "11111111-2222-3333-4444-555555555555" as import("@teammate/shared").UserId;

describe("queue drops only when the connection is back", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("holds the write while offline even after many retries", async () => {
    const online = false;
    const q = createOfflineQueue({ run: async () => { if (!online) throw new Error("offline"); }, isOnline: () => online });
    q.enqueue({ kind: "create", cardId: C1, listId: L1, title: "t", position: 0, userId: U1 });
    q.flush();
    await vi.advanceTimersByTimeAsync(0);
    for (let i = 0; i < 300; i++) {
      await vi.advanceTimersByTimeAsync(250);
      if (q.nextRetryMs() > 0) continue;
      if (q.size() === 0) continue;
      q.flush();
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(q.size()).toBe(1);
    expect(q.dropped()).toBe(0);
  });

  it("drops a write rejected twice while online", async () => {
    const q = createOfflineQueue({ run: async () => { throw new Error("rejected"); }, isOnline: () => true });
    q.enqueue({ kind: "create", cardId: C1, listId: L1, title: "t", position: 0, userId: U1 });
    q.flush();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(0);
    expect(q.size()).toBe(0);
    expect(q.dropped()).toBe(1);
  });
});
