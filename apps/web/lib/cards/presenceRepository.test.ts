import { describe, expect, it } from "vitest";

import { toCardPresence } from "./presenceRepository";

const VALID = {
  card_id: "aaaaaaaa-1111-4111-8111-111111111111",
  user_id: "cccccccc-3333-4333-8333-333333333333",
  editor_session: "session-1",
  last_seen: "2026-12-16T00:00:00.000Z",
};

describe("toCardPresence", () => {
  it("keeps a valid row", () => {
    expect(toCardPresence(VALID)).toEqual(VALID);
  });

  it("rejects rows with a missing or non-string field", () => {
    expect(
      toCardPresence({ ...VALID, last_seen: undefined }),
    ).toBeNull();
    expect(toCardPresence({ ...VALID, card_id: 42 })).toBeNull();
    expect(toCardPresence({ card_id: VALID.card_id })).toBeNull();
  });

  it("rejects ids that are strings but not branded ids", () => {
    expect(toCardPresence({ ...VALID, card_id: "not-a-card-id" })).toBeNull();
    expect(toCardPresence({ ...VALID, user_id: "not-a-user-id" })).toBeNull();
  });

  it("rejects non-object rows", () => {
    expect(toCardPresence(null)).toBeNull();
    expect(toCardPresence("row")).toBeNull();
    expect(toCardPresence(undefined)).toBeNull();
  });
});

import { presencePayloadRow } from "./presenceRepository";

describe("presencePayloadRow", () => {
  it("selects the old row for DELETE payloads", () => {
    const oldRow = { ...VALID };
    const payload = { eventType: "DELETE", new: {}, old: oldRow };
    expect(presencePayloadRow(payload)).toEqual(oldRow);
  });

  it("selects the new row for INSERT payloads", () => {
    const newRow = { ...VALID };
    const payload = { eventType: "INSERT", new: newRow, old: {} };
    expect(presencePayloadRow(payload)).toEqual(newRow);
  });
});
