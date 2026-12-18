import type { OfflineQueue } from "./offlineQueue";

/** Builds the notice for writes a flush gave up on, or null when none did. */
export function drainNotice(queue: OfflineQueue): string | null {
  return queue.takeDropped() > 0 ? DROP_NOTICE : null;
}

export const DROP_NOTICE = "Some offline edits did not reach the server and were dropped.";
