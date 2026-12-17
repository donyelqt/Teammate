// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import type { CardId, ListId, UserId } from "@teammate/shared";
import { isCardId, isUserId } from "@teammate/shared";
import type { Card } from "@/../lib/cards/cardReducer";
import { afterEach, describe, expect, it } from "vitest";

import { CardMeta } from "./CardMeta";

afterEach(cleanup);

function toUserId(raw: string): UserId {
  if (!isUserId(raw)) throw new Error("invalid user id");
  return raw as UserId;
}

function toCardId(raw: string): CardId {
  if (!isCardId(raw)) throw new Error("invalid card id");
  return raw as CardId;
}

function makeCard(overrides: Partial<Card> = {}): Card {
  return {
    id: toCardId("11111111-1111-1111-1111-111111111111"),
    list_id: "22222222-2222-2222-2222-222222222222" as ListId,
    title: "Ship the thing",
    position: 0,
    labels: [],
    assignee_ids: [],
    due_at: null,
    ...overrides,
  };
}

describe("CardMeta", () => {
  it("renders nothing when there are no labels, assignees or due date", () => {
    const { container } = render(<CardMeta card={makeCard()} />);

    expect(container.firstChild).toBeNull();
    expect(screen.queryByText("Ship the thing")).toBeNull();
    expect(screen.queryByText(/Due /)).toBeNull();
  });

  it("renders the text of every label", () => {
    render(<CardMeta card={makeCard({ labels: ["bug", "urgent"] })} />);

    expect(screen.getByText("bug")).toBeTruthy();
    expect(screen.getByText("urgent")).toBeTruthy();
  });

  it("renders no assignee chip when the card has labels but no assignees", () => {
    render(<CardMeta card={makeCard({ labels: ["bug"] })} />);

    expect(screen.getByText("bug")).toBeTruthy();
    expect(screen.queryByText(/^[A-Z]{2}$/)).toBeNull();
  });

  it("renders uppercased initials for each assignee id", () => {
    render(
      <CardMeta
        card={makeCard({
          assignee_ids: [
            toUserId("aaaaaaaa-1111-4111-8111-111111111111"),
            toUserId("bbbbbbbb-2222-4222-8222-222222222222"),
          ],
        })}
      />,
    );

    expect(screen.getByText("AA")).toBeTruthy();
    expect(screen.getByText("BB")).toBeTruthy();
  });

  it("renders the formatted due date instead of the raw ISO string", () => {
    const dueAt = "2026-07-04T15:30:00.000Z";
    const { container } = render(<CardMeta card={makeCard({ due_at: dueAt })} />);

    expect(screen.getByText(/^Due \d/)).toBeTruthy();
    expect(container.textContent).not.toContain(dueAt);
    expect(container.textContent).not.toContain("2026-07-04");
  });

  it("renders labels, due date and assignee initials together", () => {
    const { container } = render(
      <CardMeta
        card={makeCard({
          labels: ["bug", "urgent"],
          assignee_ids: [toUserId("cccccccc-3333-4333-8333-333333333333")],
          due_at: "2026-01-15T09:00:00.000Z",
        })}
      />,
    );

    expect(screen.getByText("bug")).toBeTruthy();
    expect(screen.getByText("urgent")).toBeTruthy();
    expect(screen.getByText("CC")).toBeTruthy();
    expect(screen.getByText(/^Due \d/)).toBeTruthy();
    expect(container.textContent).toContain("bug");
  });
});