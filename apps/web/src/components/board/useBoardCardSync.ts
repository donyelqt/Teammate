import type { RealtimeStatus } from "@/lib/realtime/useRealtimeChannel";
import type { QueuedWrite } from "@/../lib/cards/offlineQueue";
import {
  partitionStaleWrites,
  readStoredQueue,
  writeStoredQueue,
} from "@/../lib/cards/offlineQueueStorage";

export type { QueuedWrite };

export interface StoredWriteEntry {
  write: QueuedWrite;
  queuedAt: number;
}

export function restoreStoredWrites(
  storage: Storage,
  scope: string,
  now: number,
  staleMs: number,
): { fresh: QueuedWrite[]; stale: StoredWriteEntry[] } {
  const stored = readStoredQueue(storage, scope);
  const { fresh, stale } = partitionStaleWrites(stored, now, staleMs);
  return { fresh: fresh.map((e) => e.write), stale };
}

export function buildStaleNotice(dropped: number): string {
  const singular = dropped === 1;
  return `${dropped} offline ${singular ? "edit was" : "edits were"} too old to replay and ${singular ? "was" : "were"} dropped.`;
}

export function reconnectOutcome(
  status: RealtimeStatus,
  reconnected: boolean,
): { flush: boolean } | null {
  if (status === "error") return { flush: false };
  if (status !== "subscribed") return null;
  if (!reconnected) return null;
  return { flush: true };
}

export function shouldFlushQueue(
  queue: { nextRetryMs(): number; size(): number },
): boolean {
  if (queue.size() === 0) return false;
  return queue.nextRetryMs() <= 0;
}

export function persistQueue(
  storage: Storage,
  writes: readonly QueuedWrite[],
  scope: string | null,
): void {
  if (scope === null) return;
  if (writes.length === 0) {
    try {
      storage.removeItem(scope);
    } catch {
    }
    return;
  }
  writeStoredQueue(storage, writes, Date.now(), scope);
}