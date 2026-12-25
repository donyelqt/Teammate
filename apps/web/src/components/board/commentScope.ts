import type { CardId } from "@teammate/shared";

export function commentBelongsToBoard(
  cardIds: readonly CardId[],
  cardId: CardId,
): boolean {
  if (cardIds.length === 0) return false;
  return cardIds.includes(cardId);
}
