import type { CardId, ListId, UserId } from "@teammate/shared";

/**
 * A write waiting for the network. Mirrors the mutations the card reducer
 * already knows, so a queued write replays through the same repository
 * calls the optimistic path would have made.
 */
export type QueuedWrite =
  | { kind: "create"; cardId: CardId; listId: ListId; title: string; position: number; userId: UserId }
  | { kind: "update"; cardId: CardId; title?: string | undefined; labels?: string[] | undefined; assignee_ids?: UserId[] | undefined; due_at?: string | null | undefined }
  | { kind: "delete"; cardId: CardId }
  | { kind: "move"; cardId: CardId; listId: ListId; position: number };

export interface OfflineQueue {
  enqueue(write: QueuedWrite): void;
  flush(): void;
  size(): number;
  dropped(): number;
  takeDropped(): number;
  snapshot(): QueuedWrite[];
  restore(writes: readonly QueuedWrite[]): void;
}

interface OfflineQueueOptions {
  run: (write: QueuedWrite) => Promise<void>;
}

/**
 * Ordered replay buffer for writes that could not reach the server.
 *
 * A flush drains queued writes one at a time and stops at the first
 * failure, so order survives. A write that failed once stays queued and is
 * retried on the next flush — that is the offline path. A write that fails
 * again (the connection is back and the server rejected it) is dropped and
 * counted, and the drain continues past it, so one permanently rejected
 * write cannot block the queue forever. Concurrent flushes are ignored
 * while a drain is busy; the busy drain drains whatever is left.
 */
export function createOfflineQueue(options: OfflineQueueOptions): OfflineQueue {
  const pending: QueuedWrite[] = [];
  const failed = new Set<QueuedWrite>();
  let dropped = 0;
  let draining = false;

  async function drain(): Promise<void> {
    if (draining) return;
    draining = true;
    try {
      for (;;) {
        // The head write is removed only after its outcome is known, so a
        // failure leaves the queue untouched for the next flush.
        const write = pending[0];
        if (!write) return;
        try {
          await options.run(write);
          pending.shift();
          failed.delete(write);
        } catch {
          if (failed.has(write)) {
            // Retried and rejected again: the server is reachable and said
            // no. Drop this write and keep draining what is behind it.
            pending.shift();
            failed.delete(write);
            dropped += 1;
            continue;
          }
          // First failure: most likely still offline. Hold the write and
          // retry the whole queue on the next flush.
          failed.add(write);
          return;
        }
      }
    } finally {
      draining = false;
    }
  }

  return {
    enqueue(write) {
      pending.push(write);
    },
    flush() {
      void drain();
    },
    size() {
      return pending.length;
    },
    dropped() {
      return dropped;
    },
    // Consuming so each drop is reported once, not on every later flush.
    takeDropped() {
      const count = dropped;
      dropped = 0;
      return count;
    },
    snapshot() {
      return [...pending];
    },
    // Replays only what storage validated; unknown writes are already gone.
    restore(writes) {
      pending.push(...writes);
    },
  };
}