import type { CardId, ListId, UserId } from "@teammate/shared";

import { ApiError } from "@/lib/api/client";

export type QueuedWrite =
  | { kind: "create"; cardId: CardId; listId: ListId; title: string; position: number; userId: UserId }
  | { kind: "update"; cardId: CardId; title?: string | undefined; labels?: string[] | undefined; assignee_ids?: UserId[] | undefined; due_at?: string | null | undefined; baseUpdatedAt?: string | undefined }
  | { kind: "delete"; cardId: CardId }
  | { kind: "move"; cardId: CardId; listId: ListId; position: number; baseUpdatedAt?: string | undefined };

export interface OfflineQueue {
  enqueue(write: QueuedWrite): void;
  flush(): void;
  clear(): void;
  size(): number;
  dropped(): number;
  takeDropped(): CardId[];
  snapshot(): QueuedWrite[];
  restore(writes: readonly QueuedWrite[]): void;
  nextRetryMs(): number;
}

interface OfflineQueueOptions {
  run: (write: QueuedWrite) => Promise<void>;
  isOnline?: () => boolean;
}

const BACKOFF_CAP_MS = 30000;

function isPermanentWriteError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 429
  );
}

function backoffDelay(fails: number): number {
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
        } catch (error) {
          if (isPermanentWriteError(error)) {
            pending.shift();
            failed.delete(write);
            droppedCardIds.push(write.cardId);
            if (pending.length === 0 && retryTimer !== null) {
              clearTimeout(retryTimer);
              retryTimer = null;
            }
            continue;
          }
          if (failed.has(write) && isOnline()) {
            pending.shift();
            failed.delete(write);
            droppedCardIds.push(write.cardId);
            if (pending.length === 0 && retryTimer !== null) {
              clearTimeout(retryTimer);
              retryTimer = null;
            }
            continue;
          }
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
    clear() {
      pending.length = 0;
      failed.clear();
      droppedCardIds = [];
      retryAt = 0;
      if (retryTimer !== null) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    },
    size() {
      return pending.length;
    },
    dropped() {
      return droppedCardIds.length;
    },
    takeDropped() {
      const ids = droppedCardIds;
      droppedCardIds = [];
      return ids;
    },
    nextRetryMs,
    snapshot() {
      return [...pending];
    },
    restore(writes) {
      if (writes.length === 0) return;
      pending.push(...writes);
      void drain();
    },
  };
}