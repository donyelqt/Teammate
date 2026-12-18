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
  /**
   * Milliseconds until the head write may be retried again. 0 when the
   * head is not held back (ADR-0007: exponential jittered backoff capped
   * at 30 seconds).
   */
  nextRetryMs(): number;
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
const BACKOFF_CAP_MS = 30000;

function backoffDelay(fails: number): number {
  // Exponential: 1s, 2s, 4s, ... capped at 30s, with jitter (0.5-1.0x).
  const base = Math.min(BACKOFF_CAP_MS, 1000 * Math.pow(2, fails - 1));
  const jitter = 0.5 + Math.random() * 0.5;
  return Math.max(1, Math.floor(base * jitter));
}

export function createOfflineQueue(options: OfflineQueueOptions): OfflineQueue {
  const pending: QueuedWrite[] = [];
  const failed = new Set<QueuedWrite>();
  let dropped = 0;
  let draining = false;
  let retryAt = 0;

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
          if (pending.length === 0) retryAt = 0;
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
          // retry the whole queue after an exponential jittered backoff
          // (ADR-0007: exponential, capped at 30 seconds).
          failed.add(write);
          const fails = failed.size;
          retryAt = Date.now() + backoffDelay(fails);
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
    nextRetryMs() {
      return Math.max(0, retryAt - Date.now());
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