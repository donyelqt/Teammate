import type { UserId } from "@teammate/shared";
import { isCardId, isListId, isUserId } from "@teammate/shared";
import type { Card } from "./cardReducer";

/**
 * The cards table row and the realtime carry the same columns, so both
 * boundaries parse with one set of field guards.
 *
 * "strict" is the repository boundary: a malformed row is a caller-visible
 * error and throws. "lenient" is the realtime boundary: a malformed row is
 * dropped from the event stream and returns null.
 */
export function parseCardRow(
  row: unknown,
  mode: "strict" | "lenient",
): Card | null {
  if (!row || typeof row !== "object") {
    return fail(mode, "invalid card row");
  }
  const r = row as Record<string, unknown>;
  // Each field is bound once and then narrowed by its guard, so no cast is
  // needed and the guard cannot drift away from the value it checked.
  const id = r["id"];
  const listId = r["list_id"];
  const title = r["title"];
  const position = r["position"];
  const dueAt = r["due_at"];
  if (!isCardId(id)) return fail(mode, "invalid card id");
  if (!isListId(listId)) return fail(mode, "invalid list id");
  if (typeof title !== "string") return fail(mode, "invalid title");
  if (typeof position !== "number") {
    return fail(mode, "invalid position");
  }
  return {
    id,
    list_id: listId,
    title,
    position,
    labels: readStrings(r["labels"]),
    assignee_ids: readUserIds(r["assignee_ids"]),
    due_at: typeof dueAt === "string" ? dueAt : null,
  };
}

function fail(mode: "strict" | "lenient", message: string): null {
  if (mode === "strict") throw new Error(message);
  return null;
}

/**
 * The strict face, for the repository boundary. Throws on a malformed row
 * and returns a Card, so callers never handle null.
 */
export function strictParseCardRow(row: unknown): Card {
  const card = parseCardRow(row, "strict");
  if (card === null) throw new Error("unreachable strict parse");
  return card;
}

function readStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function readUserIds(value: unknown): UserId[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is UserId => isUserId(item));
}