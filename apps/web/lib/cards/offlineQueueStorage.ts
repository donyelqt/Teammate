import { isBoardId, isCardId, isListId, isUserId } from "@teammate/shared";
import type { BoardId, UserId } from "@teammate/shared";

import type { QueuedWrite } from "./offlineQueue";

export const OFFLINE_QUEUE_KEY = "offline-card-queue";

const OFFLINE_QUEUE_PREFIX = `${OFFLINE_QUEUE_KEY}:`;

export function offlineQueueScopeKey(userId: UserId, boardId: BoardId): string {
  return `${OFFLINE_QUEUE_PREFIX}${userId}:${boardId}`;
}

export interface StoredWrite {
  write: QueuedWrite;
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
  baseUpdatedAt?: unknown;
}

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
      let baseUpdatedAt: string | undefined;
      if (r.baseUpdatedAt !== undefined) {
        if (typeof r.baseUpdatedAt !== "string") return null;
        baseUpdatedAt = r.baseUpdatedAt;
      }
      return {
        kind: "update",
        cardId: r.cardId,
        ...patch,
        ...(baseUpdatedAt === undefined ? {} : { baseUpdatedAt }),
      };
    }
    case "delete":
      return { kind: "delete", cardId: r.cardId };
    case "move": {
      if (!isListId(r.listId) || typeof r.position !== "number") return null;
      let baseUpdatedAt: string | undefined;
      if (r.baseUpdatedAt !== undefined) {
        if (typeof r.baseUpdatedAt !== "string") return null;
        baseUpdatedAt = r.baseUpdatedAt;
      }
      return {
        kind: "move",
        cardId: r.cardId,
        listId: r.listId,
        position: r.position,
        ...(baseUpdatedAt === undefined ? {} : { baseUpdatedAt }),
      };
    }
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

export function writeStoredQueue(
  storage: Storage,
  writes: readonly QueuedWrite[],
  queuedAt: number,
  scope: string,
): void {
  const previous = readStoredQueue(storage, scope);
  const entries: StoredWrite[] = writes.map((write) => {
    const existing = previous.find((entry) => sameWrite(entry.write, write));
    return { write, queuedAt: existing ? existing.queuedAt : queuedAt };
  });

  try {
    storage.setItem(scope, JSON.stringify(entries));
  } catch {
  }
}

export function readStoredQueue(storage: Storage, scope: string): StoredWrite[] {
  let raw: string | null = null;
  try {
    raw = storage.getItem(scope);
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

export function clearOfflineQueues(storage: Storage): void {
  let keys: string[] = [];
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key) keys.push(key);
    }
  } catch {
    return;
  }
  for (const key of keys) {
    if (key === OFFLINE_QUEUE_KEY || key.startsWith(OFFLINE_QUEUE_PREFIX)) {
      try {
        storage.removeItem(key);
      } catch {
      }
    }
  }
}

export function partitionStaleWrites(
  entries: readonly StoredWrite[],
  now: number,
  maxAgeMs: number,
): { fresh: StoredWrite[]; stale: StoredWrite[] } {
  const fresh: StoredWrite[] = [];
  const stale: StoredWrite[] = [];
  for (const entry of entries) {
    if (now - entry.queuedAt > maxAgeMs) stale.push(entry);
    else fresh.push(entry);
  }
  return { fresh, stale };
}

function sameWrite(a: QueuedWrite, b: QueuedWrite): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "create" && b.kind === "create") {
    return (
      a.cardId === b.cardId &&
      a.listId === b.listId &&
      a.title === b.title &&
      a.position === b.position &&
      a.userId === b.userId
    );
  }
  if (a.kind === "move" && b.kind === "move") {
    return (
      a.cardId === b.cardId &&
      a.listId === b.listId &&
      a.position === b.position &&
      a.baseUpdatedAt === b.baseUpdatedAt
    );
  }
  if (a.kind === "delete" && b.kind === "delete") {
    return a.cardId === b.cardId;
  }
  if (a.kind === "update" && b.kind === "update") {
    return (
      a.cardId === b.cardId &&
      a.title === b.title &&
      JSON.stringify(a.labels) === JSON.stringify(b.labels) &&
      JSON.stringify(a.assignee_ids) === JSON.stringify(b.assignee_ids) &&
      a.due_at === b.due_at &&
      a.baseUpdatedAt === b.baseUpdatedAt
    );
  }
  return false;
}