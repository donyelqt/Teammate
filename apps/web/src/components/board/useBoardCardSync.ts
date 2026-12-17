import type { UserId } from "@teammate/shared";
import { isUserId } from "@teammate/shared";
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
 * A Supabase access token carries the user id in the `sub` claim. The token
 * is base64url encoded, so the payload tolerates the URL-safe alphabet.
 * Returns null for any token whose payload cannot be read as a user id, so
 * the caller can leave the identity unset rather than guess.
 */
export function resolveJwtUserId(token: string): UserId | null {
  try {
    const parts = token.split(".");
    const payload = parts[1];
    if (!payload) return null;
    const decoded = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const sub = JSON.parse(decoded).sub;
    if (!isUserId(sub)) return null;
    return sub;
  } catch {
    return null;
  }
}

/**
 * Decide what a realtime channel status change means for the offline queue.
 *
 * A reconnect is "error then subscribed". The flush and the dropped-write
 * report must both happen on that transition, and they must happen in one
 * place: two separate effects cannot share the reconnect latch, because the
 * flush clears it before the second effect reads it in the same commit.
 *
 * Returns the flush flag and the dropped count to report, or null when the
 * status change is not a reconnect.
 */
export function reconnectOutcome(
  status: RealtimeStatus,
  reconnected: boolean,
  dropped: number,
): { flush: boolean; dropped: number } | null {
  if (status === "error") return { flush: false, dropped: 0 };
  if (status !== "subscribed") return null;
  if (!reconnected) return null;
  return { flush: true, dropped };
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