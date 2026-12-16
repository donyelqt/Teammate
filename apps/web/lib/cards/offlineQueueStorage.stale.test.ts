import type { CardId } from "@teammate/shared";
import { describe, expect, it } from "vitest";

import type { StoredWrite } from "./offlineQueueStorage";
import { partitionStaleWrites } from "./offlineQueueStorage";

const CARD_ID = "11111111-1111-4111-8111-111111111111" as CardId;

function entry(queuedAt: number): StoredWrite {
  return {
    write: { kind: "delete", cardId: CARD_ID },
    queuedAt,
  };
}

describe("stale write partitioning", () => {
  it("keeps recent writes and reports nothing stale", () => {
    const now = 1700000000000;
    const entries = [entry(now - 1000), entry(now - 60000)];

    const { fresh, stale } = partitionStaleWrites(entries, now, 24 * 60 * 60 * 1000);

    expect(fresh).toHaveLength(2);
    expect(stale).toHaveLength(0);
  });

  it("splits at the age limit and preserves queue order in both parts", () => {
    const now = 1700000000000;
    const limit = 60000;
    const entries = [
      entry(now - 1000),
      entry(now - 70000),
      entry(now - 2000),
      entry(now - 120000),
    ];

    const { fresh, stale } = partitionStaleWrites(entries, now, limit);

    expect(fresh).toEqual([entries[0], entries[2]]);
    expect(stale).toEqual([entries[1], entries[3]]);
  });

  it("treats a write exactly at the limit as fresh", () => {
    const now = 1700000000000;
    const limit = 60000;

    const { fresh, stale } = partitionStaleWrites([entry(now - limit)], now, limit);

    expect(fresh).toHaveLength(1);
    expect(stale).toHaveLength(0);
  });

  it("treats a future timestamp as fresh, not stale", () => {
    const now = 1700000000000;

    const { stale } = partitionStaleWrites([entry(now + 5000)], now, 60000);

    expect(stale).toHaveLength(0);
  });
});