import { isListId, type ListId } from "@teammate/shared";

export interface BoardList {
  readonly id: ListId;
  readonly name: string;
  readonly position: number;
}

export function parseListRow(
  row: unknown,
  mode: "strict" | "lenient",
): BoardList | null {
  if (!row || typeof row !== "object") {
    return fail(mode, "invalid list row");
  }
  const r = row as Record<string, unknown>;
  const id = r["id"];
  const name = r["name"];
  const position = r["position"];
  if (!isListId(id)) return fail(mode, "invalid list id");
  if (typeof name !== "string") return fail(mode, "invalid list name");
  if (typeof position !== "number") {
    return fail(mode, "invalid list position");
  }
  return {
    id,
    name,
    position,
  };
}

function fail(mode: "strict" | "lenient", message: string): null {
  if (mode === "strict") throw new Error(message);
  return null;
}

export function strictParseListRow(row: unknown): BoardList {
  const list = parseListRow(row, "strict");
  if (list === null) throw new Error("unreachable strict parse");
  return list;
}

export function sortLists(lists: readonly BoardList[]): BoardList[] {
  return lists.slice().sort((a, b) => a.position - b.position);
}
