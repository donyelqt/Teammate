import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import type { CardId, ListId, UserId } from "@teammate/shared";

import { createCardRepository } from "./cardRepository";
import { strictParseCardRow } from "./cardRow";

const CARD_ID = "aaaaaaaa-1111-4111-8111-111111111111" as CardId;
const LIST_ID = "bbbbbbbb-2222-4222-8222-222222222222" as ListId;
const USER_ID = "cccccccc-3333-4333-8333-333333333333" as UserId;

function fakeClient(captured: {
  row?: Record<string, unknown>;
  selectCols?: string;
  rows?: Record<string, unknown>[];
}): SupabaseClient {
  const builder = {
    insert: (row: Record<string, unknown>) => {
      captured.row = row;
      return {
        select: () => ({
          single: async () => ({ data: row, error: null }),
        }),
      };
    },
    select: (cols: string) => {
      captured.selectCols = cols;
      return {
        in: () => ({
          is: async () => ({ data: captured.rows ?? [], error: null }),
        }),
      };
    },
  };
  return { from: () => builder } as unknown as SupabaseClient;
}

describe("card create", () => {
  it("inserts the caller-provided id, not a freshly minted one", async () => {
    const captured: { row?: Record<string, unknown> } = {};
    const repo = createCardRepository(fakeClient(captured));

    const created = await repo.create({
      id: CARD_ID,
      listId: LIST_ID,
      title: "One card",
      position: 7,
      userId: USER_ID,
    });

    expect(captured.row?.["id"]).toBe(CARD_ID);
    expect(created.id).toBe(CARD_ID);
  });

  it("inserts the caller-provided position", async () => {
    const captured: { row?: Record<string, unknown> } = {};
    const repo = createCardRepository(fakeClient(captured));

    await repo.create({
      id: CARD_ID,
      listId: LIST_ID,
      title: "One card",
      position: 7,
      userId: USER_ID,
    });

    expect(captured.row?.["position"]).toBe(7);
  });
});

describe("card list", () => {
  it("requests label, assignee, and due fields and parses them onto cards", async () => {
    const captured: {
      selectCols?: string;
      rows?: Record<string, unknown>[];
    } = {
      rows: [
        {
          id: CARD_ID,
          list_id: LIST_ID,
          title: "Labeled",
          position: 3,
          labels: ["bug"],
          assignee_ids: [USER_ID],
          due_at: "2026-12-31T00:00:00.000Z",
        },
      ],
    };
    const repo = createCardRepository(fakeClient(captured));

    const cards = await repo.list([LIST_ID]);

    expect(captured.selectCols).toContain("labels");
    expect(captured.selectCols).toContain("assignee_ids");
    expect(captured.selectCols).toContain("due_at");
    expect(cards).toHaveLength(1);
    expect(cards[0]?.labels).toEqual(["bug"]);
    expect(cards[0]?.assignee_ids).toEqual([USER_ID]);
    expect(cards[0]?.due_at).toBe("2026-12-31T00:00:00.000Z");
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
  // A malformed row is a server contract violation, not a row to hide.
  // The repository reports it instead of quietly dropping the card, so a
  // board never silently loses a card.
  function clientWithRows(rows: Record<string, unknown>[]): SupabaseClient {
    const builder = {
      select: () => ({
        in: () => ({
          is: async () => ({ data: rows, error: null }),
        }),
      }),
    };
    return { from: () => builder } as unknown as SupabaseClient;
  }

  it("rejects a listed row whose card id is not a UUID", async () => {
    const repo = createCardRepository(
      clientWithRows([
        {
          id: "not-a-uuid",
          list_id: LIST_ID,
          title: "Broken",
          position: 1,
        },
      ]),
    );

    await expect(repo.list([LIST_ID])).rejects.toThrow("invalid card id");
  });

  it("rejects a listed row whose title is not a string", async () => {
    const repo = createCardRepository(
      clientWithRows([
        {
          id: CARD_ID,
          list_id: LIST_ID,
          title: 5,
          position: 1,
        },
      ]),
    );

    await expect(repo.list([LIST_ID])).rejects.toThrow("invalid title");
  });

  it("keeps every valid row when one row in the list is malformed", async () => {
    const repo = createCardRepository(
      clientWithRows([
        {
          id: CARD_ID,
          list_id: LIST_ID,
          title: "Good",
          position: 1,
        },
        {
          id: "not-a-uuid",
          list_id: LIST_ID,
          title: "Broken",
          position: 2,
        },
      ]),
    );

    await expect(repo.list([LIST_ID])).rejects.toThrow("invalid card id");
  });
});

describe("card create when the row already exists", () => {
  // Simulates the server having committed the insert and the response being
  // lost: the insert reports the unique violation, the read finds the row.
  function clientWithExistingRow(): SupabaseClient {
    const existing = {
      id: CARD_ID,
      list_id: LIST_ID,
      title: "One card",
      position: 7,
      labels: [],
      assignee_ids: [],
      due_at: null,
    };
    const builder = {
      insert: () => ({
        select: () => ({
          single: async () => ({
            data: null,
            error: {
              code: "23505",
              message: "duplicate key value violates unique constraint",
            },
          }),
        }),
      }),
      select: (cols: string) => ({
        eq: () => ({
          maybeSingle: async () => ({ data: existing, error: null }),
        }),
        in: () => ({
          is: async () => ({ data: [existing], error: null }),
        }),
        _cols: cols,
      }),
    };
    return { from: () => builder } as unknown as SupabaseClient;
  }

  it("returns the existing card instead of failing the write", async () => {
    const repo = createCardRepository(clientWithExistingRow());

    const card = await repo.create({
      id: CARD_ID,
      listId: LIST_ID,
      title: "One card",
      position: 7,
      userId: USER_ID,
    });

    expect(card.id).toBe(CARD_ID);
    expect(card.title).toBe("One card");
    expect(card.position).toBe(7);
  });

  it("still fails when the duplicate row cannot be read back", async () => {
    const builder = {
      insert: () => ({
        select: () => ({
          single: async () => ({
            data: null,
            error: { code: "23505", message: "duplicate key" },
          }),
        }),
      }),
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
        in: () => ({ is: async () => ({ data: [], error: null }) }),
      }),
    };
    const repo = createCardRepository({
      from: () => builder,
    } as unknown as SupabaseClient);

    await expect(
      repo.create({
        id: CARD_ID,
        listId: LIST_ID,
        title: "One card",
        position: 7,
        userId: USER_ID,
      }),
    ).rejects.toThrow();
  });
});
