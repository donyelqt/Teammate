import { describe, expect, it } from "vitest";

import {
  BoardResponseSchema,
  CardResponseSchema,
  CommentResponseSchema,
  ListResponseSchema,
  MemberResponseSchema,
  WorkspaceResponseSchema,
  boardsResponseSchema,
  cardsResponseSchema,
  commentsResponseSchema,
  listsResponseSchema,
  membersResponseSchema,
  workspacesResponseSchema,
} from "./api-contract.js";

// Realistic payloads matching the FastAPI Pydantic response models
// (apps/api/server/routers/*). These lock the shared contract to the wire.

const board = {
  id: "11111111-1111-4111-8111-111111111111",
  workspace_id: "22222222-2222-4222-8222-222222222222",
  name: "Launch board",
  position: 0,
  created_by: "33333333-3333-4333-8333-333333333333",
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

const list = {
  id: "44444444-4444-4444-8444-444444444444",
  board_id: "11111111-1111-4111-8111-111111111111",
  name: "Todo",
  position: 0,
  wip_limit: null,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

const card = {
  id: "55555555-5555-4555-8555-555555555555",
  list_id: "44444444-4444-4444-8444-444444444444",
  title: "Write the contract",
  description: "",
  position: 0,
  assignee_ids: [],
  due_at: null,
  labels: ["backend"],
  archived_at: null,
  created_by: "33333333-3333-4333-8333-333333333333",
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

const comment = {
  id: "66666666-6666-4666-8666-666666666666",
  card_id: "55555555-5555-4555-8555-555555555555",
  author_id: "33333333-3333-4333-8333-333333333333",
  body: "Looks good",
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

const member = {
  user_id: "33333333-3333-4333-8333-333333333333",
  email: "d@example.com",
  display_name: "Doniel",
  role: "owner",
};

const workspace = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Acme",
  slug: "acme",
  role: "owner",
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

describe("api-contract wire shapes", () => {
  it("parses a single board and the board list", () => {
    expect(BoardResponseSchema.parse(board)).toMatchObject({ name: "Launch board" });
    expect(boardsResponseSchema.parse([board])).toHaveLength(1);
  });

  it("parses a list (with nullable wip_limit) and the list list", () => {
    expect(ListResponseSchema.parse(list)).toMatchObject({ name: "Todo", wip_limit: null });
    expect(listsResponseSchema.parse([list])).toHaveLength(1);
  });

  it("parses a card with archived_at/due_at null and labels", () => {
    expect(CardResponseSchema.parse(card)).toMatchObject({ title: "Write the contract", labels: ["backend"] });
    expect(cardsResponseSchema.parse([card])).toHaveLength(1);
  });

  it("parses a comment and the comment list", () => {
    expect(CommentResponseSchema.parse(comment)).toMatchObject({ body: "Looks good" });
    expect(commentsResponseSchema.parse([comment])).toHaveLength(1);
  });

  it("parses a member and the member list", () => {
    expect(MemberResponseSchema.parse(member)).toMatchObject({ role: "owner" });
    expect(membersResponseSchema.parse([member])).toHaveLength(1);
  });

  it("parses a workspace and the workspace list", () => {
    expect(WorkspaceResponseSchema.parse(workspace)).toMatchObject({ slug: "acme" });
    expect(workspacesResponseSchema.parse([workspace])).toHaveLength(1);
  });

  it("rejects a card missing a required field", () => {
    const { title, ...withoutTitle } = card;
    expect(() => CardResponseSchema.parse(withoutTitle)).toThrow();
  });

  it("rejects a member with a non-string role", () => {
    expect(() => MemberResponseSchema.parse({ ...member, role: 1 })).toThrow();
  });
});