import type { CardId } from "@teammate/shared";

/**
 * True when a comment belongs to the board this screen shows.
 *
 * The comments table has no board column, so row level security scopes rows
 * by workspace, not by board. A comment written on another board in the same
 * workspace would otherwise enter this board's state. The card ids on this
 * board are the only comment ids this screen owns.
 *
 * Before the first card load the card list is not known yet, so the scope is
 * open. The hydrate that follows drops any row whose card is not on the
 * board.
 */
export function commentBelongsToBoard(
  cardIds: readonly CardId[],
  cardId: CardId,
): boolean {
  if (cardIds.length === 0) return true;
  return cardIds.includes(cardId);
}
