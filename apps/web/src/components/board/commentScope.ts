import type { CardId } from "@teammate/shared";

export function commentBelongsToBoard(
  cardIds: readonly CardId[],
  cardId: CardId,
): boolean {
  if (cardIds.length === 0) return true;
  return cardIds.includes(cardId);
}
