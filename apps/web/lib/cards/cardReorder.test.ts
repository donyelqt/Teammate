import { describe, it, expect } from "vitest";
import type { CardId, ListId } from "@teammate/shared";
import { isCardId, isListId } from "@teammate/shared";
import {
	cardReducer,
	createCardState,
	type Card,
	type CardState,
} from "./cardReducer";

function toCardId(raw: string): CardId {
	if (!isCardId(raw)) throw new Error("invalid card id");
	return raw;
}

function toListId(raw: string): ListId {
	if (!isListId(raw)) throw new Error("invalid list id");
	return raw;
}

const LIST_A: ListId = toListId("11111111-1111-4111-8111-111111111111");
const LIST_B: ListId = toListId("22222222-2222-4222-8222-222222222222");

const CARD_A: CardId = toCardId("aaaaaaaa-0000-4000-8000-000000000001");
const CARD_B: CardId = toCardId("bbbbbbbb-0000-4000-8000-000000000002");
const CARD_C: CardId = toCardId("cccccccc-0000-4000-8000-000000000003");
const CARD_X: CardId = toCardId("dddddddd-0000-4000-8000-000000000004");
const CARD_Y: CardId = toCardId("eeeeeeee-0000-4000-8000-000000000005");
const CARD_MISSING: CardId = toCardId("ffffffff-0000-4000-8000-000000000006");

function card(overrides: Partial<Card> & { id: CardId }): Card {
	return {
		list_id: LIST_A,
		title: "Card",
		position: 0,
		labels: [],
		assignee_ids: [],
		due_at: null,
		...overrides,
	};
}

function deck(): Card[] {
	return [
		card({ id: CARD_A, list_id: LIST_A, title: "A", position: 0 }),
		card({ id: CARD_B, list_id: LIST_A, title: "B", position: 1 }),
		card({ id: CARD_C, list_id: LIST_A, title: "C", position: 2 }),
		card({ id: CARD_X, list_id: LIST_B, title: "X", position: 0 }),
		card({ id: CARD_Y, list_id: LIST_B, title: "Y", position: 1 }),
	];
}

function hydrated(cards: Card[]): CardState {
	return cardReducer(createCardState(), { type: "hydrate", cards });
}

function move(
	state: CardState,
	cardId: CardId,
	target: Card,
): CardState {
	return cardReducer(state, {
		type: "optimistic",
		mutation: {
			kind: "move",
			cardId,
			listId: target.list_id,
			position: target.position,
		},
	});
}

function cardById(state: CardState, id: CardId): Card {
	const found = state.cards.find((c) => c.id === id);
	if (!found) throw new Error(`card ${id} is not in the deck`);
	return found;
}

function listOrder(state: CardState, listId: ListId): CardId[] {
	return state.cards
		.filter((c) => c.list_id === listId)
		.sort((a, b) => a.position - b.position)
		.map((c) => c.id);
}

describe("cardReducer move ordering", () => {
	it("moves a card onto a target card's position within the same list", () => {
		const before = hydrated([
			card({ id: CARD_A, list_id: LIST_A, title: "A", position: 0 }),
			card({ id: CARD_B, list_id: LIST_A, title: "B", position: 1 }),
			card({ id: CARD_C, list_id: LIST_A, title: "C", position: 2 }),
		]);
		const target = cardById(before, CARD_C);

		const next = move(before, CARD_A, target);

		expect(cardById(next, CARD_A).position).toBe(target.position);
		expect(cardById(next, CARD_A).list_id).toBe(LIST_A);
		expect(cardById(next, CARD_B).position).toBe(1);

		const order = listOrder(next, LIST_A);
		expect(order).toHaveLength(3);
		expect(new Set(order)).toEqual(new Set([CARD_A, CARD_B, CARD_C]));
		expect(order).not.toEqual([CARD_A, CARD_B, CARD_C]);
		expect(order.indexOf(CARD_B)).toBeLessThan(order.indexOf(CARD_A));
	});

	it("moves a card into another list and keeps that list's cards ordered", () => {
		const before = hydrated(deck());
		const target = cardById(before, CARD_Y);

		const next = move(before, CARD_A, target);

		const moved = cardById(next, CARD_A);
		expect(moved.list_id).toBe(LIST_B);
		expect(moved.position).toBe(target.position);

		expect(listOrder(next, LIST_A)).toEqual([CARD_B, CARD_C]);

		const listB = listOrder(next, LIST_B);
		expect(listB).toContain(CARD_A);
		expect(listB.indexOf(CARD_X)).toBeLessThan(listB.indexOf(CARD_Y));
		expect(cardById(next, CARD_X).position).toBe(0);
		expect(listOrder(next, LIST_B).indexOf(CARD_X)).toBe(0);
	});

	it("leaves the deck unchanged when a card is moved onto its own id and position", () => {
		const before = hydrated(deck());
		const target = cardById(before, CARD_B);

		const next = move(before, CARD_B, target);

		expect(next.cards).toEqual(before.cards);
		expect(listOrder(next, LIST_A)).toEqual([CARD_A, CARD_B, CARD_C]);
		expect(listOrder(next, LIST_B)).toEqual([CARD_X, CARD_Y]);
	});

	it("leaves ordering unchanged for an unknown card or an out-of-range target", () => {
		const before = hydrated(deck());

		const unknownTarget = cardReducer(before, {
			type: "optimistic",
			mutation: {
				kind: "move",
				cardId: CARD_MISSING,
				listId: LIST_A,
				position: 1,
			},
		});
		expect(unknownTarget.cards).toEqual(before.cards);
		expect(listOrder(unknownTarget, LIST_A)).toEqual([
			CARD_A,
			CARD_B,
			CARD_C,
		]);
		expect(listOrder(unknownTarget, LIST_B)).toEqual([CARD_X, CARD_Y]);

		const outOfRange = cardReducer(before, {
			type: "optimistic",
			mutation: {
				kind: "move",
				cardId: CARD_A,
				listId: LIST_A,
				position: 99,
			},
		});
		const otherOrder = listOrder(outOfRange, LIST_A).filter(
			(id) => id !== CARD_A,
		);
		expect(otherOrder).toEqual([CARD_B, CARD_C]);
		expect(cardById(outOfRange, CARD_B).position).toBe(
			cardById(before, CARD_B).position,
		);
		expect(cardById(outOfRange, CARD_C).position).toBe(
			cardById(before, CARD_C).position,
		);
		expect(cardById(outOfRange, CARD_A).list_id).toBe(LIST_A);
		expect(listOrder(outOfRange, LIST_B)).toEqual([CARD_X, CARD_Y]);
		expect(outOfRange.cards.map((c) => c.id).sort()).toEqual(
			before.cards.map((c) => c.id).sort(),
		);
	});
});