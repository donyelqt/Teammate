import { describe, expect, it } from "vitest";
import type { CardId } from "@teammate/shared";
import { isCardId } from "@teammate/shared";

import { commentBelongsToBoard } from "./commentScope";

function toCardId(raw: string): CardId {
  if (!isCardId(raw)) throw new Error("invalid card id");
  return raw;
}

const CARD_A = toCardId("aaaaaaaa-1111-4111-8111-111111111111");
const CARD_B = toCardId("bbbbbbbb-2222-4222-8222-222222222222");

describe("commentBelongsToBoard", () => {
  it("accepts a comment on a card this board owns", () => {
    expect(commentBelongsToBoard([CARD_A, CARD_B], CARD_A)).toBe(true);
  });

  it("rejects a comment on a card from another board", () => {
    expect(commentBelongsToBoard([CARD_A], CARD_B)).toBe(false);
  });

  it("accepts any card before the board card list is known", () => {
    expect(commentBelongsToBoard([], CARD_B)).toBe(true);
  });
});
