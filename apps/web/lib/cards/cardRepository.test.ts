import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import type { CardId, ListId, UserId } from "@teammate/shared";

import { createCardRepository } from "./cardRepository";

const CARD_ID = "aaaaaaaa-1111-4111-8111-111111111111" as CardId;
const LIST_ID = "bbbbbbbb-2222-4222-8222-222222222222" as ListId;
const USER_ID = "cccccccc-3333-4333-8333-333333333333" as UserId;

function fakeClient(captured: { row?: Record<string, unknown> }): SupabaseClient {
  const builder = {
    insert: (row: Record<string, unknown>) => {
      captured.row = row;
      return {
        select: () => ({
          single: async () => ({ data: row, error: null }),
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
