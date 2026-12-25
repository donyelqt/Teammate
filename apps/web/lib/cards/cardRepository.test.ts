import { describe, expect, it } from "vitest";

import type { BoardId, CardId, ListId, UserId } from "@teammate/shared";

import { createCardRepository } from "./cardRepository";
import { strictParseCardRow } from "./cardRow";
import { fakeApi } from "@/lib/api/fakeApi";

const CARD_ID = "aaaaaaaa-1111-4111-8111-111111111111" as CardId;
const LIST_ID = "bbbbbbbb-2222-4222-8222-222222222222" as ListId;
const BOARD_ID = "eeeeeeee-5555-4555-8555-555555555555" as BoardId;
const USER_ID = "cccccccc-3333-4333-8333-333333333333" as UserId;

function cardRow(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: CARD_ID,
    list_id: LIST_ID,
    title: "One card",
    description: "",
    position: 7,
    assignee_ids: [],
    due_at: null,
    labels: [],
    archived_at: null,
    created_by: USER_ID,
    created_at: "2026-12-16T12:00:00.000Z",
    updated_at: "2026-12-16T12:00:00.000Z",
    ...over,
  };
}

describe("card create", () => {
  it("POSTs to the list's card endpoint with the caller-provided id and position", async () => {
    const api = fakeApi(() => cardRow());
    const repo = createCardRepository(api);

    await repo.create({
      boardId: BOARD_ID,
      id: CARD_ID,
      listId: LIST_ID,
      title: "One card",
      position: 7,
      userId: USER_ID,
    });

    const call = api.calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.path).toBe(`/api/v1/boards/${BOARD_ID}/lists/${LIST_ID}/cards`);
    expect(call.body).toMatchObject({ id: CARD_ID, title: "One card", position: 7 });
  });

  it("returns the created card parsed", async () => {
    const api = fakeApi(() => cardRow({ labels: ["bug"], assignee_ids: [USER_ID] }));
    const repo = createCardRepository(api);

    const created = await repo.create({
      boardId: BOARD_ID,
      id: CARD_ID,
      listId: LIST_ID,
      title: "One card",
      position: 7,
      userId: USER_ID,
    });

    expect(created.id).toBe(CARD_ID);
    expect(created.labels).toEqual(["bug"]);
    expect(created.assignee_ids).toEqual([USER_ID]);
  });
});

describe("card list", () => {
  it("GETs the board's cards and filters to the requested lists and non-archived", async () => {
    const api = fakeApi(() => [
      cardRow({ id: CARD_ID, list_id: LIST_ID }),
      cardRow({ id: "ffffffff-6666-4666-8666-666666666666" as CardId, list_id: "aaaaaaaa-7777-4777-8777-777777777777" as ListId }),
      cardRow({ id: "eeeeeeee-8888-4888-8888-888888888888" as CardId, list_id: LIST_ID, archived_at: "2026-01-01T00:00:00Z" }),
    ]);
    const repo = createCardRepository(api);

    const cards = await repo.list(BOARD_ID, [LIST_ID]);

    expect(api.calls[0]!.method).toBe("GET");
    expect(api.calls[0]!.path).toBe(`/api/v1/boards/${BOARD_ID}/cards`);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.id).toBe(CARD_ID);
  });

  it("returns [] without a request when there are no lists", async () => {
    const api = fakeApi(() => []);
    const repo = createCardRepository(api);

    const cards = await repo.list(BOARD_ID, []);

    expect(cards).toEqual([]);
    expect(api.calls).toHaveLength(0);
  });

  it("lists every non-archived card on the board without a list filter", async () => {
    const api = fakeApi(() => [
      cardRow({ id: CARD_ID, list_id: LIST_ID }),
      cardRow({
        id: "ffffffff-6666-4666-8666-666666666666" as CardId,
        list_id: "aaaaaaaa-7777-4777-8777-777777777777" as ListId,
      }),
      cardRow({
        id: "eeeeeeee-8888-4888-8888-888888888888" as CardId,
        list_id: LIST_ID,
        archived_at: "2026-01-01T00:00:00Z",
      }),
    ]);
    const repo = createCardRepository(api);

    const cards = await repo.listAll(BOARD_ID);

    expect(api.calls[0]!.path).toBe(`/api/v1/boards/${BOARD_ID}/cards`);
    expect(cards.map((card) => card.id)).toEqual([
      CARD_ID,
      "ffffffff-6666-4666-8666-666666666666",
    ]);
  });
});

describe("card update", () => {
  it("PATCHes /cards/{id} with only the provided fields", async () => {
    const api = fakeApi(() => cardRow({ title: "Renamed" }));
    const repo = createCardRepository(api);

    await repo.update(CARD_ID, { title: "Renamed", labels: ["bug"] });

    const call = api.calls[0]!;
    expect(call.method).toBe("PATCH");
    expect(call.path).toBe(`/api/v1/cards/${CARD_ID}`);
    expect(call.body).toEqual({ title: "Renamed", labels: ["bug"] });
  });

  it("includes base_updated_at when the caller supplies the card version", async () => {
    const api = fakeApi(() => cardRow({ title: "Renamed" }));
    const repo = createCardRepository(api);

    await repo.update(CARD_ID, {
      title: "Renamed",
      baseUpdatedAt: "2026-12-16T12:00:00.000Z",
    });

    expect(api.calls[0]!.body).toEqual({
      title: "Renamed",
      base_updated_at: "2026-12-16T12:00:00.000Z",
    });
  });
});

describe("card move", () => {
  it("PATCHes list_id and position", async () => {
    const api = fakeApi(() => cardRow({ position: 3 }));
    const repo = createCardRepository(api);

    await repo.move(CARD_ID, LIST_ID, 3);

    const call = api.calls[0]!;
    expect(call.method).toBe("PATCH");
    expect(call.body).toEqual({ list_id: LIST_ID, position: 3 });
  });

  it("includes the base and returns the updated card", async () => {
    const api = fakeApi(() =>
      cardRow({ position: 3, updated_at: "2026-12-16T13:00:00.000Z" }),
    );
    const repo = createCardRepository(api);

    const moved = await repo.move(CARD_ID, LIST_ID, 3, "2026-12-16T12:00:00.000Z");

    expect(api.calls[0]!.body).toEqual({
      list_id: LIST_ID,
      position: 3,
      base_updated_at: "2026-12-16T12:00:00.000Z",
    });
    expect(moved.position).toBe(3);
    expect(moved.updated_at).toBe("2026-12-16T13:00:00.000Z");
  });
});

describe("card delete", () => {
  it("DELETEs /cards/{id}", async () => {
    const api = fakeApi(() => ({}));
    const repo = createCardRepository(api);

    await repo.delete(CARD_ID);

    expect(api.calls[0]!.method).toBe("DELETE");
    expect(api.calls[0]!.path).toBe(`/api/v1/cards/${CARD_ID}`);
  });
});

describe("card row parsing", () => {
  it("keeps only string labels and valid UUID assignees from malformed arrays", () => {
    const card = strictParseCardRow({
      id: CARD_ID,
      list_id: LIST_ID,
      title: "One card",
      position: 1,
      labels: ["bug", 5, null],
      assignee_ids: [USER_ID, "not-a-uuid", 42],
      due_at: "2026-12-31T00:00:00.000Z",
    });
    expect(card.labels).toEqual(["bug"]);
    expect(card.assignee_ids).toEqual([USER_ID]);
  });

  it("defaults a non-string due_at to null", () => {
    const card = strictParseCardRow({
      id: CARD_ID,
      list_id: LIST_ID,
      title: "One card",
      position: 1,
      due_at: 12345,
    });
    expect(card.due_at).toBeNull();
    expect(card.labels).toEqual([]);
    expect(card.assignee_ids).toEqual([]);
  });
});

describe("card row boundary", () => {
  it("rejects a row whose card id is not a UUID", async () => {
    const api = fakeApi(() => [
      { id: "not-a-uuid", list_id: LIST_ID, title: "Broken", position: 1, description: "", assignee_ids: [], due_at: null, labels: [], archived_at: null, created_by: USER_ID, created_at: "", updated_at: "" },
    ]);
    const repo = createCardRepository(api);

    await expect(repo.list(BOARD_ID, [LIST_ID])).rejects.toThrow("invalid card id");
  });

  it("rejects a row whose title is not a string", async () => {
    const api = fakeApi(() => [
      { id: CARD_ID, list_id: LIST_ID, title: 5, position: 1, description: "", assignee_ids: [], due_at: null, labels: [], archived_at: null, created_by: USER_ID, created_at: "", updated_at: "" },
    ]);
    const repo = createCardRepository(api);

    await expect(repo.list(BOARD_ID, [LIST_ID])).rejects.toThrow("invalid title");
  });

  it("propagates the parse error when one row in the list is malformed", async () => {
    const api = fakeApi(() => [
      cardRow({ id: CARD_ID }),
      { id: "not-a-uuid", list_id: LIST_ID, title: "Broken", position: 2, description: "", assignee_ids: [], due_at: null, labels: [], archived_at: null, created_by: USER_ID, created_at: "", updated_at: "" },
    ]);
    const repo = createCardRepository(api);

    await expect(repo.list(BOARD_ID, [LIST_ID])).rejects.toThrow("invalid card id");
  });
});

describe("card create when the row already exists", () => {
  it("surfaces the API conflict/error rather than silently succeeding", async () => {
    const api = fakeApi(() => {
      throw new Error("409 Conflict");
    });
    const repo = createCardRepository(api);

    await expect(
      repo.create({
        boardId: BOARD_ID,
        id: CARD_ID,
        listId: LIST_ID,
        title: "One card",
        position: 7,
        userId: USER_ID,
      }),
    ).rejects.toThrow();
  });
});
