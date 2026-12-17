import type { ListId } from "@teammate/shared";
import { isListId } from "@teammate/shared";

export interface BoardList {
  readonly id: ListId;
  readonly name: string;
  readonly position: number;
}

/**
 * The lists table row and the board load both read the same columns, so the
 * row guard lives in one place.
 *
 * "strict" is the repository boundary: a malformed row is a caller-visible
 * error and throws. "lenient" drops the row and returns null.
 */
export function parseListRow(
  row: unknown,
  mode: "strict" | "lenient",
): BoardList | null {
  if (!row || typeof row !== "object") {
    return fail(mode, "invalid list row");
  }
  const r = row as Record<string, unknown>;
  if (!isListId(r["id"])) return fail(mode, "invalid list id");
  if (typeof r["name"] !== "string") return fail(mode, "invalid list name");
  if (typeof r["position"] !== "number") {
    return fail(mode, "invalid list position");
  }
  return {
    id: r["id"] as ListId,
    name: r["name"] as string,
    position: r["position"] as number,
  };
}

function fail(mode: "strict" | "lenient", message: string): null {
  if (mode === "strict") throw new Error(message);
  return null;
}

/**
 * The strict face, for the board load. Throws on a malformed row and returns
 * a BoardList, so callers never handle null.
 */
export function strictParseListRow(row: unknown): BoardList {
  const list = parseListRow(row, "strict");
  if (list === null) throw new Error("unreachable strict parse");
  return list;
}

/**
 * Board lists render in position order.
 */
export function sortLists(lists: readonly BoardList[]): BoardList[] {
  return lists.slice().sort((a, b) => a.position - b.position);
}
