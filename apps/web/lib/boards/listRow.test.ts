import { describe, expect, it } from "vitest";
import type { ListId } from "@teammate/shared";
import { isListId } from "@teammate/shared";

import { parseListRow, sortLists, strictParseListRow } from "./listRow";

function toListId(raw: string): ListId {
  if (!isListId(raw)) throw new Error("invalid list id");
  return raw;
}

const LIST_A = toListId("aaaaaaaa-1111-4111-8111-111111111111");
const LIST_B = toListId("bbbbbbbb-2222-4222-8222-222222222222");

const VALID = {
  id: LIST_A,
  name: "Todo",
  position: 1,
};

describe("parseListRow", () => {
  it("keeps a valid row", () => {
    expect(parseListRow(VALID, "strict")).toEqual(VALID);
  });

  it("throws on a malformed row in strict mode", () => {
    expect(() => parseListRow({ ...VALID, id: "nope" }, "strict")).toThrow(
      "invalid list id",
    );
    expect(() =>
      parseListRow({ ...VALID, position: "1" }, "strict"),
    ).toThrow("invalid list position");
  });

  it("drops a malformed row in lenient mode", () => {
    expect(parseListRow({ ...VALID, name: 42 }, "lenient")).toBeNull();
    expect(parseListRow(undefined, "lenient")).toBeNull();
  });
});

describe("strictParseListRow", () => {
  it("returns the row without a null check at the call site", () => {
    expect(strictParseListRow(VALID).name).toBe("Todo");
  });
});

describe("sortLists", () => {
  it("orders lists by position", () => {
    const sorted = sortLists([
      { id: LIST_B, name: "Doing", position: 2 },
      { id: LIST_A, name: "Todo", position: 1 },
    ]);
    expect(sorted.map((l) => l.name)).toEqual(["Todo", "Doing"]);
  });

  it("does not mutate the input", () => {
    const input = [
      { id: LIST_B, name: "Doing", position: 2 },
      { id: LIST_A, name: "Todo", position: 1 },
    ];
    sortLists(input);
    expect(input.map((l) => l.name)).toEqual(["Doing", "Todo"]);
  });
});
