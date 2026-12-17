import { isCardId, isListId, isUserId } from "@teammate/shared";

import type { QueuedWrite } from "./offlineQueue";

export const OFFLINE_QUEUE_KEY = "offline-card-queue";

export interface StoredWrite {
  write: QueuedWrite;
  /** When the write was queued, used to decide if it is too old to replay. */
  queuedAt: number;
}

interface StoredWriteShape {
  kind: string;
  cardId: unknown;
  listId?: unknown;
  title?: unknown;
  position?: unknown;
  userId?: unknown;
  labels?: unknown;
  assignee_ids?: unknown;
  due_at?: unknown;
}

/**
 * Validate one stored write the same way the repository boundary does, so
 * corrupt or hostile storage can never inject a malformed write.
 */
function toQueuedWrite(raw: unknown): QueuedWrite | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as StoredWriteShape;
  if (typeof r.kind !== "string") return null;
  if (!isCardId(r.cardId)) return null;

  switch (r.kind) {
    case "create":
      if (!isListId(r.listId) || !isUserId(r.userId)) return null;
      if (typeof r.title !== "string") return null;
      if (typeof r.position !== "number") return null;
      return {
        kind: "create",
        cardId: r.cardId,
        listId: r.listId,
        title: r.title,
        position: r.position,
        userId: r.userId,
      };
    case "update": {
      const patch: Record<string, unknown> = {};
      if (r.title !== undefined) {
        if (typeof r.title !== "string") return null;
        patch.title = r.title;
      }
      if (r.labels !== undefined) {
        if (!Array.isArray(r.labels)) return null;
        for (const label of r.labels) if (typeof label !== "string") return null;
        patch.labels = r.labels;
      }
      if (r.assignee_ids !== undefined) {
        if (!Array.isArray(r.assignee_ids)) return null;
        for (const id of r.assignee_ids) if (!isUserId(id)) return null;
        patch.assignee_ids = r.assignee_ids;
      }
      if (r.due_at !== undefined) {
        if (r.due_at !== null && typeof r.due_at !== "string") return null;
        patch.due_at = r.due_at;
      }
      return { kind: "update", cardId: r.cardId, ...patch };
    }
    case "delete":
      return { kind: "delete", cardId: r.cardId };
    case "move":
      if (!isListId(r.listId) || typeof r.position !== "number") return null;
      return {
        kind: "move",
        cardId: r.cardId,
        listId: r.listId,
        position: r.position,
      };
    default:
      return null;
  }
}

function toStoredWrite(raw: unknown): StoredWrite | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { write?: unknown; queuedAt?: unknown };
  const write = toQueuedWrite(r.write);
  if (!write) return null;
  if (typeof r.queuedAt !== "number" || !Number.isFinite(r.queuedAt)) return null;
  return { write, queuedAt: r.queuedAt };
}

/**
 * Persist the pending writes. A write already in storage keeps its
 * original timestamp, so re-saving an unchanged queue never makes a write
 * look fresh and defeats the staleness rule.
 */
export function writeStoredQueue(
  storage: Storage,
  writes: readonly QueuedWrite[],
  queuedAt: number,
): void {
  const previous = readStoredQueue(storage);
  const entries: StoredWrite[] = writes.map((write) => {
    const existing = previous.find((entry) => sameWrite(entry.write, write));
    return { write, queuedAt: existing ? existing.queuedAt : queuedAt };
  });

  try {
    storage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(entries));
  } catch {
    // A full or blocked store must not break the board; the queue still
    // works in memory and simply will not outlive this tab.
  }
}

export function readStoredQueue(storage: Storage): StoredWrite[] {
  let raw: string | null = null;
  try {
    raw = storage.getItem(OFFLINE_QUEUE_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const entries: StoredWrite[] = [];
  for (const item of parsed) {
    const entry = toStoredWrite(item);
    if (entry) entries.push(entry);
  }
  return entries;
}

/**
 * Split restored writes by age. Older than `maxAgeMs` means the board has
 * moved on while offline, so replaying it could clobber newer state.
 */
export function partitionStaleWrites(
  entries: readonly StoredWrite[],
  now: number,
  maxAgeMs: number,
): { fresh: StoredWrite[]; stale: StoredWrite[] } {
  const fresh: StoredWrite[] = [];
  const stale: StoredWrite[] = [];
  for (const entry of entries) {
    // A clock skewing forward yields a negative age, which is fresh.
    if (now - entry.queuedAt > maxAgeMs) stale.push(entry);
    else fresh.push(entry);
  }
  return { fresh, stale };
}

function sameWrite(a: QueuedWrite, b: QueuedWrite): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "create") {
    const other = b as Extract<QueuedWrite, { kind: "create" }>;
    const self = a as Extract<QueuedWrite, { kind: "create" }>;
    return (
      self.cardId === other.cardId &&
      self.listId === other.listId &&
      self.title === other.title &&
      self.position === other.position &&
      self.userId === other.userId
    );
  }
  if (a.kind === "move") {
    const other = b as Extract<QueuedWrite, { kind: "move" }>;
    const self = a as Extract<QueuedWrite, { kind: "move" }>;
    return (
      self.cardId === other.cardId &&
      self.listId === other.listId &&
      self.position === other.position
    );
  }
  if (a.kind === "delete") {
    const other = b as Extract<QueuedWrite, { kind: "delete" }>;
    return a.cardId === other.cardId;
  }
  const other = b as Extract<QueuedWrite, { kind: "update" }>;
  const self = a as Extract<QueuedWrite, { kind: "update" }>;
  return (
    self.cardId === other.cardId &&
    self.title === other.title &&
    JSON.stringify(self.labels) === JSON.stringify(other.labels) &&
    JSON.stringify(self.assignee_ids) === JSON.stringify(other.assignee_ids) &&
    self.due_at === other.due_at
  );
}