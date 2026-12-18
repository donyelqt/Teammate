// @vitest-environment jsdom

import type { CardId } from "@teammate/shared";
import { describe, expect, it } from "vitest";

import { pruneEditing } from "./usePresence";

const A = "11111111-1111-4111-8111-111111111111" as CardId;
const B = "22222222-2222-4222-8222-222222222222" as CardId;
const C = "33333333-3333-4333-8333-333333333333" as CardId;
const DELETED = "99999999-9999-4999-8999-999999999999" as CardId;

describe("pruneEditing", () => {
  it("keeps an entry for a card still on the board", () => {
    const editing = new Set([A, B]);
    expect(pruneEditing(editing, [A, B])).toEqual(new Set([A, B]));
  });

  it("drops an entry for a card deleted elsewhere", () => {
    expect(pruneEditing(new Set([A, DELETED]), [A])).toEqual(new Set([A]));
  });

  it("drops every entry when the board emptied", () => {
    expect(pruneEditing(new Set([A, B, C]), [])).toEqual(new Set());
  });

  it("keeps tracking when the caller has no card list yet", () => {
    const editing = new Set([A]);
    expect(pruneEditing(editing, undefined)).toBe(editing);
  });

  it("returns a new set so the ref is replaced, not mutated", () => {
    const editing = new Set([A, DELETED]);
    const pruned = pruneEditing(editing, [A]);
    expect(pruned).not.toBe(editing);
    expect(editing.has(DELETED)).toBe(true);
  });
});
