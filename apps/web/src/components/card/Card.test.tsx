// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CardId, ListId } from "@teammate/shared";
import { isCardId, isListId } from "@teammate/shared";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Card } from "@/../lib/cards/cardReducer";
import type { CardComment } from "@/lib/cards/commentReducer";
import { CardItem } from "./Card";

afterEach(cleanup);

function toCardId(raw: string): CardId {
if (!isCardId(raw)) throw new Error("invalid card id");
return raw as CardId;
}

function toListId(raw: string): ListId {
if (!isListId(raw)) throw new Error("invalid list id");
return raw as ListId;
}

function makeCard(overrides: Partial<Card> = {}): Card {
  return {
    id: toCardId("aaaaaaaa-0000-4000-8000-000000000001"),
    list_id: toListId("cccccccc-0000-4000-8000-000000000003"),
    title: "Target card",
    position: 1,
    labels: [],
    assignee_ids: [],
    due_at: null,
    ...overrides,
  };
}

function renderCard(card: Card) {
  const onDragStart = vi.fn();
  const onDragOver = vi.fn();
  const onDragLeave = vi.fn();
  const onDrop = vi.fn();
  const view = render(
    <CardItem
      card={card}
      editing={false}
      editTitle=""
      onEditStart={vi.fn()}
      onEditChange={vi.fn()}
      onEditSave={vi.fn()}
      onEditCancel={vi.fn()}
      onDelete={vi.fn()}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      isDraggingOver={false}
      isPending={false}
      onEditLabels={vi.fn()}
      onEditAssignees={vi.fn()}
      onEditDueDate={vi.fn()}
      presence={[]}
      comments={[] as CardComment[]}
      currentUserId={null}
      onAddComment={vi.fn()}
      onDeleteComment={vi.fn()}
    />,
  );
  return { ...view, onDragStart, onDragOver, onDragLeave, onDrop };
}

describe("CardItem drag and drop", () => {
  it("puts the dragged card id in the dataTransfer on drag start", () => {
    const { onDragStart } = renderCard(makeCard({ id: toCardId("aaaaaaaa-0000-4000-8000-000000000001") }));

    fireEvent.dragStart(screen.getByText("Target card").closest("div")!, {
      dataTransfer: { setData: vi.fn(), getData: vi.fn() },
    });

    expect(onDragStart).toHaveBeenCalledWith("aaaaaaaa-0000-4000-8000-000000000001");
  });

  it("emits the dragged id from dataTransfer so reorder targets other cards", () => {
    const { onDrop } = renderCard(makeCard({ id: toCardId("aaaaaaaa-0000-4000-8000-000000000001") }));
    const dragged = screen.getByText("Target card").closest("div")!;
    const data = new Map<string, string>();
    const dataTransfer = {
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? "",
    };

    fireEvent.dragStart(dragged, { dataTransfer });
    fireEvent.drop(dragged, { dataTransfer });

    expect(onDrop).toHaveBeenCalledTimes(1);
    const [draggedId, targetId] = onDrop.mock.calls[0]!;
    expect(draggedId).toBe("aaaaaaaa-0000-4000-8000-000000000001");
    expect(targetId).toBe("aaaaaaaa-0000-4000-8000-000000000001");
  });

  it("passes the real dragged id when another card is dropped onto this one", () => {
    const { onDrop } = renderCard(makeCard({ id: toCardId("aaaaaaaa-0000-4000-8000-000000000001") }));
    const target = screen.getByText("Target card").closest("div")!;
    const data = new Map<string, string>();
    const dataTransfer = {
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? "",
    };

    data.set("text/plain", "bbbbbbbb-0000-4000-8000-000000000002");
    fireEvent.drop(target, { dataTransfer });

    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(onDrop).toHaveBeenCalledWith("bbbbbbbb-0000-4000-8000-000000000002", "aaaaaaaa-0000-4000-8000-000000000001");
  });

  it("ignores the drop when the dragged payload is not a card id", () => {
    const { onDrop } = renderCard(makeCard({ id: toCardId("aaaaaaaa-0000-4000-8000-000000000001") }));
    const target = screen.getByText("Target card").closest("div")!;
    const dataTransfer = {
      setData: vi.fn(),
      getData: () => "not-a-uuid",
    };

    fireEvent.drop(target, { dataTransfer });

    // A payload from outside the board is not a self-drop. Falling back to
    // the target id would disguise a foreign drop as an internal one and
    // make the board's handler no-op silently.
    expect(onDrop).not.toHaveBeenCalled();
  });
});