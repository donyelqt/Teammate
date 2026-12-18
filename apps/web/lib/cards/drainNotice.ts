import type { CardId } from "@teammate/shared";

import type { OfflineQueue } from "./offlineQueue";

export interface DropOutcome {
  readonly notice: string | null;
  readonly droppedCardIds: readonly CardId[];
}

/** Builds the notice for writes a flush gave up on, and names them so the
 * caller can clear each card's optimistic pending state. */
export function drainNotice(queue: OfflineQueue): DropOutcome {
  const droppedCardIds = queue.takeDropped();
  if (droppedCardIds.length === 0) return { notice: null, droppedCardIds };
  return { notice: DROP_NOTICE, droppedCardIds };
}

export const DROP_NOTICE = "Some offline edits did not reach the server and were dropped.";