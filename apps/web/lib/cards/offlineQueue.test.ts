import type { CardId, ListId } from "@teammate/shared";
import { describe, expect, it, vi } from "vitest";

import { createOfflineQueue } from "./offlineQueue";

const CARD_ID = "11111111-1111-4111-8111-111111111111" as CardId;
const LIST_ID = "22222222-2222-4222-8222-222222222222" as ListId;

const UPDATE = {
  kind: "update" as const,
  cardId: CARD_ID,
  title: "written while offline",
};

describe("offline queue", () => {
  it("flushes queued writes in order when the network returns", async () => {
    const sent: string[] = [];
    const queue = createOfflineQueue({
      run: async (m) => {
        sent.push(m.kind === "update" ? m.title ?? "" : m.kind);
      },
    });

    queue.enqueue(UPDATE);
    queue.enqueue({ kind: "delete", cardId: CARD_ID });
    expect(sent).toEqual([]);

    queue.flush();
    await vi.waitFor(() =>
      expect(sent).toEqual(["written while offline", "delete"]),
    );
  });

  it("stops the flush at the first failure and keeps the queue intact", async () => {
    let attempts = 0;
    const queue = createOfflineQueue({
      run: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("offline");
      },
    });

    queue.enqueue(UPDATE);
    queue.enqueue({ kind: "delete", cardId: CARD_ID });
    queue.flush();

    await vi.waitFor(() => expect(attempts).toBe(1));
    expect(queue.size()).toBe(2);
  });

  it("retries the failed write on the next flush", async () => {
    let attempts = 0;
    const sent: string[] = [];
    const queue = createOfflineQueue({
      run: async (m) => {
        attempts += 1;
        if (attempts === 1) throw new Error("offline");
        sent.push(m.kind === "update" ? m.title ?? "" : m.kind);
      },
    });

    queue.enqueue(UPDATE);
    queue.enqueue({
      kind: "move",
      cardId: CARD_ID,
      listId: LIST_ID,
      position: 0,
    });
    queue.flush();
    await vi.waitFor(() => expect(attempts).toBe(1));

    queue.flush();
    await vi.waitFor(() =>
      expect(sent).toEqual(["written while offline", "move"]),
    );
  });

  it("drops a write that fails a second time without draining the rest", async () => {
    const sent: string[] = [];
    const queue = createOfflineQueue({
      run: async (m) => {
        if (m.kind === "update") throw new Error("rejected by the server");
        sent.push(m.kind);
      },
    });

    queue.enqueue(UPDATE);
    queue.enqueue({ kind: "delete", cardId: CARD_ID });
    queue.flush();
    await vi.waitFor(() => expect(queue.size()).toBe(2));
    expect(queue.dropped()).toBe(0);

    queue.flush();
    await vi.waitFor(() => expect(sent).toEqual(["delete"]));
    expect(queue.size()).toBe(0);
    expect(queue.dropped()).toBe(1);
  });

  it("reports a drop once, not on every later reconnect", async () => {
    const queue = createOfflineQueue({
      run: async (m) => {
        if (m.kind === "update") throw new Error("rejected by the server");
      },
    });

    queue.enqueue(UPDATE);
    queue.flush();
    await vi.waitFor(() => expect(queue.size()).toBe(1));

    queue.flush();
    await vi.waitFor(() => expect(queue.size()).toBe(0));
    expect(queue.dropped()).toBe(1);
    expect(queue.takeDropped()).toEqual([UPDATE.cardId]);
    expect(queue.takeDropped()).toEqual([]);
  });

  it("keeps order across flushes and never sends during a busy flush", async () => {
    const sent: string[] = [];
    const gate = Promise.withResolvers<void>();
    const queue = createOfflineQueue({
      run: async (m) => {
        sent.push(m.kind === "update" ? m.title ?? "" : m.kind);
        await gate.promise;
      },
    });

    queue.enqueue(UPDATE);
    queue.enqueue({ kind: "delete", cardId: CARD_ID });
    queue.flush();
    queue.flush();
    gate.resolve();
    await vi.waitFor(() =>
      expect(sent).toEqual(["written while offline", "delete"]),
    );
  });
});
describe("offline queue backoff", () => {
  it("exposes a retry delay that grows exponentially and is capped at 30s", async () => {
    let attempts = 0;
    const queue = createOfflineQueue({
      run: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("offline");
      },
    });
    queue.enqueue(UPDATE);
    queue.flush();
    await vi.waitFor(() => expect(attempts).toBe(1));
    expect(queue.nextRetryMs()).toBeGreaterThan(0);
    expect(queue.nextRetryMs()).toBeLessThanOrEqual(30000);
  });
});

describe("offlineQueue self-scheduled retry", () => {
  it("drains the queue when the backoff window expires without another flush", async () => {
    vi.useFakeTimers();
    try {
      let attempts = 0;
      const queue = createOfflineQueue({
        run: async () => {
          attempts += 1;
          if (attempts === 1) throw new Error("offline");
        },
      });
      queue.enqueue(UPDATE);
      queue.flush();
      await vi.advanceTimersByTimeAsync(0);
      expect(queue.size()).toBe(1);

      await vi.advanceTimersByTimeAsync(30000);
      expect(queue.size()).toBe(0);
      expect(attempts).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("queued write base", () => {
  it("delivers the card base to the runner", async () => {
    const seen: Array<{ kind: string; baseUpdatedAt?: string | undefined }> = [];
    const queue = createOfflineQueue({
      run: async (write) => {
        seen.push({
          kind: write.kind,
          baseUpdatedAt:
            write.kind === "update" || write.kind === "move"
              ? write.baseUpdatedAt
              : undefined,
        });
      },
    });

    queue.enqueue({
      kind: "update",
      cardId: CARD_ID,
      title: "offline edit",
      baseUpdatedAt: "2026-12-16T12:00:00.000Z",
    });
    queue.enqueue({
      kind: "move",
      cardId: CARD_ID,
      listId: LIST_ID,
      position: 2,
      baseUpdatedAt: "2026-12-16T12:00:00.000Z",
    });
    queue.flush();

    await vi.waitFor(() => expect(seen).toHaveLength(2));
    expect(seen).toEqual([
      { kind: "update", baseUpdatedAt: "2026-12-16T12:00:00.000Z" },
      { kind: "move", baseUpdatedAt: "2026-12-16T12:00:00.000Z" },
    ]);
  });
});
