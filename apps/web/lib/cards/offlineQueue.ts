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
  /** Ids of writes a flush gave up on, consumed when read. */
  takeDropped(): CardId[];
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
  /** Reports whether the connection is up. A write is dropped only when it
   * fails twice while online; while offline it is retried and never dropped. */
  isOnline?: () => boolean;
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
  const isOnline = options.isOnline ?? (() => true);
  const pending: QueuedWrite[] = [];
  const failed = new Set<QueuedWrite>();
  let droppedCardIds: CardId[] = [];
  let draining = false;
  let retryAt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  function nextRetryMs(): number {
    return Math.max(0, retryAt - Date.now());
  }

  // The watcher's early return on an unexpired backoff leaves nothing to
  // fire the flush once the window opens, so the queue schedules its own
  // retry rather than stranding the write behind a "Saving…" header.
  function scheduleRetry(): void {
    if (retryTimer !== null) return;
    const delay = nextRetryMs();
    if (delay <= 0) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (pending.length > 0) void drain();
    }, delay);
  }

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
          if (pending.length === 0) {
            retryAt = 0;
            if (retryTimer !== null) {
              clearTimeout(retryTimer);
              retryTimer = null;
            }
          }
        } catch {
          if (failed.has(write) && isOnline()) {
            // Retried and rejected again: the server is reachable and said
            // no. Drop this write and keep draining what is behind it.
            pending.shift();
            failed.delete(write);
            droppedCardIds.push(write.cardId);
            if (pending.length === 0 && retryTimer !== null) {
              clearTimeout(retryTimer);
              retryTimer = null;
            }
            continue;
          }
          // First failure: most likely still offline. Hold the write and
          // retry the whole queue after an exponential jittered backoff
          // (ADR-0007: exponential, capped at 30 seconds).
          failed.add(write);
          const fails = failed.size;
          retryAt = Date.now() + backoffDelay(fails);
          scheduleRetry();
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
      return droppedCardIds.length;
    },
    // Consuming so each drop is reported once, not on every later flush.
    takeDropped() {
      const ids = droppedCardIds;
      droppedCardIds = [];
      return ids;
    },
    nextRetryMs,
    snapshot() {
      return [...pending];
    },
    // Replays only what storage validated; unknown writes are already gone.
    restore(writes) {
      if (writes.length === 0) return;
      pending.push(...writes);
      // A restored write must be attempted without waiting for the next
      // watcher tick, or a tab that restored after a reload can stay on
      // "Saving…" until an unrelated event forces a flush.
      void drain();
    },
  };
}