import type { RealtimeStatus } from "@/lib/realtime/useRealtimeChannel";
import type { QueuedWrite } from "@/../lib/cards/offlineQueue";
import {
  OFFLINE_QUEUE_KEY,
  partitionStaleWrites,
  readStoredQueue,
  writeStoredQueue,
} from "@/../lib/cards/offlineQueueStorage";

export type { QueuedWrite };

export interface StoredWriteEntry {
  write: QueuedWrite;
  queuedAt: number;
}

/**
 * Queue reactivation on load. A write older than a day cannot be trusted to
 * not clobber newer server state, so it is discarded rather than replayed.
 */
export function restoreStoredWrites(
  storage: Storage,
  now: number,
  staleMs: number,
): { fresh: QueuedWrite[]; stale: StoredWriteEntry[] } {
  const stored = readStoredQueue(storage);
  const { fresh, stale } = partitionStaleWrites(stored, now, staleMs);
  return { fresh: fresh.map((e) => e.write), stale };
}

export function buildStaleNotice(dropped: number): string {
  const singular = dropped === 1;
  return `${dropped} offline ${singular ? "edit was" : "edits were"} too old to replay and ${singular ? "was" : "were"} dropped.`;
}

/**
 * Decide what a realtime channel status change means for the offline queue.
 *
 * A reconnect is "error then subscribed". The flush must happen on that
 * transition, and it must happen in one place: two separate effects cannot
 * share the reconnect latch, because the flush clears it before the second
 * effect reads it in the same commit.
 *
 * The number of dropped writes is read from the queue inside the timer that
 * runs the flush, not here.
 */
export function reconnectOutcome(
  status: RealtimeStatus,
  reconnected: boolean,
): { flush: boolean } | null {
  if (status === "error") return { flush: false };
  if (status !== "subscribed") return null;
  if (!reconnected) return null;
  return { flush: true };
}

/**
 * Decide whether the periodic watcher should flush the offline queue now.
 *
 * The queue owns retry timing: its backoff (ADR-0007) and its self-retry
 * timer are the single source of truth for when a head write may be
 * attempted. The watcher only asks "may I flush?" and otherwise stands
 * down, so it never competes with the timer and never strands a write by
 * returning early on a condition the queue already handles.
 *
 * Returning true with an empty queue is harmless: the queue drains to
 * nothing. Returning false on an empty queue is the common no-op tick.
 */
export function shouldFlushQueue(
  queue: { nextRetryMs(): number; size(): number },
): boolean {
  if (queue.size() === 0) return false;
  return queue.nextRetryMs() <= 0;
}

export function persistQueue(storage: Storage, writes: readonly QueuedWrite[]): void {
  if (writes.length === 0) {
    try {
      storage.removeItem(OFFLINE_QUEUE_KEY);
    } catch {
      // Storage being unavailable only costs persistence, never data.
    }
    return;
  }
  writeStoredQueue(storage, writes, Date.now());
}