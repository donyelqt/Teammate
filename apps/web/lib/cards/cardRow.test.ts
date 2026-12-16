import { describe, expect, it } from "vitest";

import { parseCardRow, strictParseCardRow } from "./cardRow";

const CARD_ID = "aaaaaaaa-0000-4000-8000-000000000001";
const LIST_ID = "bbbbbbbb-0000-4000-8000-000000000002";
const USER_ID = "cccccccc-0000-4000-8000-000000000003";

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: CARD_ID,
    list_id: LIST_ID,
    title: "One card",
    position: 1,
    labels: ["bug"],
    assignee_ids: [USER_ID],
    due_at: "2026-12-31T00:00:00.000Z",
    ...overrides,
  };
}

describe("parseCardRow", () => {
  it("parses a well-formed row into a Card", () => {
    const card = strictParseCardRow(row());

    expect(card.id).toBe(CARD_ID);
    expect(card.list_id).toBe(LIST_ID);
    expect(card.title).toBe("One card");
    expect(card.position).toBe(1);
    expect(card.labels).toEqual(["bug"]);
    expect(card.assignee_ids).toEqual([USER_ID]);
    expect(card.due_at).toBe("2026-12-31T00:00:00.000Z");
  });

  it("keeps only string labels and branded assignee ids", () => {
    const card = strictParseCardRow(
      row({
        labels: ["bug", 5, null],
        assignee_ids: [USER_ID, "not-a-uuid", 42],
      }),
    );

    expect(card.labels).toEqual(["bug"]);
    expect(card.assignee_ids).toEqual([USER_ID]);
  });

  it("defaults a non-string due_at to null and missing arrays to empty", () => {
    const card = strictParseCardRow(
      row({ labels: undefined, assignee_ids: undefined, due_at: 12345 }),
    );

    expect(card.due_at).toBeNull();
    expect(card.labels).toEqual([]);
    expect(card.assignee_ids).toEqual([]);
  });

  describe("mode behavior for malformed rows", () => {
    const bad = [
      ["non-object", null],
      ["non-object string", "nope"],
      ["empty object", {}],
      ["invalid card id", row({ id: "not-a-uuid" })],
      ["invalid list id", row({ list_id: "not-a-uuid" })],
      ["non-string title", row({ title: 5 })],
      ["non-numeric position", row({ position: "1" })],
    ] as const;

    it.each(bad)("strict mode throws for %s", (_label, value) => {
      expect(() => parseCardRow(value, "strict")).toThrow();
    });

    it.each(bad)("lenient mode returns null for %s", (_label, value) => {
      expect(parseCardRow(value, "lenient")).toBeNull();
    });

    it("both modes agree that a valid row is valid", () => {
      expect(parseCardRow(row(), "strict")).toEqual(
        parseCardRow(row(), "lenient"),
      );
    });
  });
});