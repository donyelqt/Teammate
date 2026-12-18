import type { CardId } from "@teammate/shared";
import { describe, expect, it, vi } from "vitest";

import { DROP_NOTICE, drainNotice } from "./drainNotice";
import { createOfflineQueue } from "./offlineQueue";

const CARD_ID = "11111111-1111-4111-8111-111111111111" as CardId;

/** A write the server rejects outright is dropped rather than retried. */
const PUBLIC_REJECTION = new Error("Card no longer exists");

function queueThatDrops() {
  return createOfflineQueue({
    run: async () => {
      throw PUBLIC_REJECTION;
    },
  });
}

function queueThatSucceeds() {
  return createOfflineQueue({
    run: async () => {},
  });
}

describe("drainNotice", () => {
  it("reports a write the queue dropped", async () => {
    const queue = queueThatDrops();
    queue.enqueue({ kind: "update", cardId: CARD_ID, title: "lost" });

    queue.flush();
    await vi.waitFor(() => expect(queue.size()).toBe(1));

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 60000);
    queue.flush();
    vi.useRealTimers();

    await vi.waitFor(() => expect(queue.size()).toBe(0));
    expect(queue.dropped()).toBe(1);
    expect(drainNotice(queue)).toBe(DROP_NOTICE);
  });

  it("stays silent when every write succeeded", async () => {
    const queue = queueThatSucceeds();
    queue.enqueue({ kind: "update", cardId: CARD_ID, title: "kept" });
    queue.flush();

    await vi.waitFor(() => expect(queue.size()).toBe(0));
    expect(drainNotice(queue)).toBeNull();
  });

  it("stays silent when the write is only retried, not dropped", async () => {
    let attempts = 0;
    const queue = createOfflineQueue({
      run: async () => {
        attempts += 1;
        if (attempts === 1) {
          const err = new Error("offline");
          err.name = "TypeError";
          throw err;
        }
      },
    });
    queue.enqueue({ kind: "update", cardId: CARD_ID, title: "retry later" });
    queue.flush();

    await vi.waitFor(() => expect(attempts).toBe(1));
    expect(queue.size()).toBe(1);
    expect(drainNotice(queue)).toBeNull();
  });

  it("is consumed once so a later flush does not repeat it", async () => {
    const queue = queueThatDrops();
    queue.enqueue({ kind: "delete", cardId: CARD_ID });

    queue.flush();
    await vi.waitFor(() => expect(queue.size()).toBe(1));

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 60000);
    queue.flush();
    vi.useRealTimers();

    await vi.waitFor(() => expect(queue.size()).toBe(0));
    expect(drainNotice(queue)).toBe(DROP_NOTICE);
    expect(drainNotice(queue)).toBeNull();
  });
});
