// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Card } from "@/../lib/cards/cardReducer";
import { CardEditors } from "./CardEditors";

afterEach(cleanup);

function makeCard(overrides: Partial<Card> = {}): Card {
  return {
    id: "card-1" as Card["id"],
    list_id: "list-1" as Card["list_id"],
    title: "Ship the editor",
    position: 0,
    labels: ["bug"],
    assignee_ids: [],
    due_at: null,
    ...overrides,
  };
}

function renderEditors(card: Card = makeCard()) {
  const onEditLabels = vi.fn();
  const onEditAssignees = vi.fn();
  const onEditDueDate = vi.fn();
  const view = render(
    <CardEditors
      card={card}
      onEditLabels={onEditLabels}
      onEditAssignees={onEditAssignees}
      onEditDueDate={onEditDueDate}
    />,
  );
  return { ...view, onEditLabels, onEditAssignees, onEditDueDate };
}

function dateInput(container: HTMLElement): HTMLInputElement {
  const node = container.querySelector<HTMLInputElement>('input[type="date"]');
  if (!node) throw new Error("no date input rendered");
  return node;
}

describe("CardEditors", () => {
  it("keeps all three add affordances closed at mount", () => {
    const { container } = renderEditors();

    expect(screen.getByRole("button", { name: "+ Label" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "+ Assignee" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Due" })).toBeTruthy();
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(container.querySelector('input[type="date"]')).toBeNull();
    expect(container.querySelectorAll("input")).toHaveLength(0);
    expect(container.querySelectorAll("button")).toHaveLength(3);
  });

  it("reveals a label text input when the label affordance is clicked", () => {
    renderEditors();

    fireEvent.click(screen.getByRole("button", { name: "+ Label" }));

    expect(screen.getByRole("textbox")).toBeTruthy();
    expect(screen.getByPlaceholderText("Label name")).toBeTruthy();
  });

  it("appends the typed label to the card's existing labels", () => {
    const { onEditLabels } = renderEditors(
      makeCard({ labels: ["bug", "urgent"] }),
    );

    fireEvent.click(screen.getByRole("button", { name: "+ Label" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "backend" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onEditLabels).toHaveBeenCalledTimes(1);
    expect(onEditLabels).toHaveBeenCalledWith("card-1", [
      "bug",
      "urgent",
      "backend",
    ]);
  });

  it("appends to an empty label list when the card has no labels yet", () => {
    const { onEditLabels } = renderEditors(makeCard({ labels: [] }));

    fireEvent.click(screen.getByRole("button", { name: "+ Label" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "design" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onEditLabels).toHaveBeenCalledWith("card-1", ["design"]);
  });

  it("does not add a label when the value is empty", () => {
    const { onEditLabels } = renderEditors();

    fireEvent.click(screen.getByRole("button", { name: "+ Label" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onEditLabels).not.toHaveBeenCalled();
  });

  it("does not add a label when the value is only whitespace", () => {
    const { onEditLabels } = renderEditors();

    fireEvent.click(screen.getByRole("button", { name: "+ Label" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onEditLabels).not.toHaveBeenCalled();
  });

  it("reveals an assignee text input when the assignee affordance is clicked", () => {
    renderEditors();

    fireEvent.click(screen.getByRole("button", { name: "+ Assignee" }));

    expect(screen.getByRole("textbox")).toBeTruthy();
    expect(screen.getByPlaceholderText("User ID")).toBeTruthy();
  });

  it("appends the typed user id to the card's existing assignee ids", () => {
    const { onEditAssignees } = renderEditors(
      makeCard({ assignee_ids: ["alice-1" as Card["assignee_ids"][number], "bob-2" as Card["assignee_ids"][number]] }),
    );

    fireEvent.click(screen.getByRole("button", { name: "+ Assignee" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "carol-3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onEditAssignees).toHaveBeenCalledTimes(1);
    expect(onEditAssignees).toHaveBeenCalledWith("card-1", [
      "alice-1",
      "bob-2",
      "carol-3",
    ]);
  });

  it("appends to an empty assignee list when the card has no assignees yet", () => {
    const { onEditAssignees } = renderEditors(makeCard({ assignee_ids: [] }));

    fireEvent.click(screen.getByRole("button", { name: "+ Assignee" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "dana-4" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onEditAssignees).toHaveBeenCalledWith("card-1", ["dana-4"]);
  });

  it("does not add an assignee when the value is empty", () => {
    const { onEditAssignees } = renderEditors();

    fireEvent.click(screen.getByRole("button", { name: "+ Assignee" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onEditAssignees).not.toHaveBeenCalled();
  });

  it("does not add an assignee when the value is only whitespace", () => {
    const { onEditAssignees } = renderEditors();

    fireEvent.click(screen.getByRole("button", { name: "+ Assignee" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: " " } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onEditAssignees).not.toHaveBeenCalled();
  });

  it("reveals a date input when the due date affordance is clicked", () => {
    const { container } = renderEditors();

    fireEvent.click(screen.getByRole("button", { name: "Due" }));

    expect(dateInput(container)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  });

  it("reports the chosen date to onEditDueDate as an ISO date string", () => {
    const { container, onEditDueDate } = renderEditors();

    fireEvent.click(screen.getByRole("button", { name: "Due" }));
    const dueInput = dateInput(container);
    expect(dueInput).toHaveProperty("value", "");
    fireEvent.change(dueInput, { target: { value: "2026-04-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onEditDueDate).toHaveBeenCalledTimes(1);
    expect(onEditDueDate).toHaveBeenCalledWith("card-1", "2026-04-01");
  });

  it("reports null when the due date is cleared", () => {
    const { container, onEditDueDate } = renderEditors(
      makeCard({ due_at: "2026-04-01" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Due" }));
    expect(dateInput(container)).toHaveProperty("value", "2026-04-01");
    fireEvent.change(dateInput(container), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onEditDueDate).toHaveBeenCalledTimes(1);
    expect(onEditDueDate).toHaveBeenCalledWith("card-1", null);
  });
});