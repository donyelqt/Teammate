import { useState } from "react";

import { isUserId, type CardId, type UserId } from "@teammate/shared";

import type { Card } from "@/../lib/cards/cardReducer";

export function CardEditors({
  card,
  onEditLabels,
  onEditAssignees,
  onEditDueDate,
}: {
  card: Card;
  onEditLabels: (cardId: CardId, labels: string[]) => void;
  onEditAssignees: (cardId: CardId, assignee_ids: UserId[]) => void;
  onEditDueDate: (cardId: CardId, due_at: string | null) => void;
}) {
  const [editingLabels, setEditingLabels] = useState(false);
  const [editingAssignees, setEditingAssignees] = useState(false);
  const [editingDueDate, setEditingDueDate] = useState(false);
  const [labelInput, setLabelInput] = useState("");
  const [assigneeInput, setAssigneeInput] = useState("");
  const [assigneeError, setAssigneeError] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState(card.due_at || "");

  const addAssignee = () => {
    const value = assigneeInput.trim();
    if (!value) return;
    if (!isUserId(value)) {
      setAssigneeError("That is not a user ID. A user ID is a UUID.");
      return;
    }
    setAssigneeError(null);
    onEditAssignees(card.id, [...card.assignee_ids, value]);
    setAssigneeInput("");
    setEditingAssignees(false);
  };

  return (
    <>
  {/* Edit controls */}
  <div className={`mt-2 flex gap-1 transition-opacity duration-150 ease-out focus-within:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 ${editingLabels || editingAssignees || editingDueDate ? "opacity-100" : "opacity-0"}`}>
    <button
      type="button"
      onClick={() => setEditingLabels(!editingLabels)}
      className="rounded-[3px] px-2 py-1 text-xs font-medium text-muted transition-[color,transform] duration-150 ease-out hover:bg-surface-2 hover:text-foreground active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
    >
      + Label
    </button>
    <button
      type="button"
      onClick={() => setEditingAssignees(!editingAssignees)}
      className="rounded-[3px] px-2 py-1 text-xs font-medium text-muted transition-[color,transform] duration-150 ease-out hover:bg-surface-2 hover:text-foreground active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
    >
      + Assignee
    </button>
    <button
      type="button"
      onClick={() => setEditingDueDate(!editingDueDate)}
      className="rounded-[3px] px-2 py-1 text-xs font-medium text-muted transition-[color,transform] duration-150 ease-out hover:bg-surface-2 hover:text-foreground active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
    >
      Due
    </button>
  </div>

  {/* Label input */}
  {editingLabels && (
    <div className="mt-2 flex gap-1">
      <input
        value={labelInput}
        onChange={(e) => setLabelInput(e.target.value)}
        placeholder="Label name"
        className="flex-1 rounded-[3px] border border-border/20 bg-background px-2 py-1 text-sm text-foreground outline-none placeholder:text-muted focus-visible:border-foreground focus-visible:outline-none"
      />
      <button
        onClick={() => {
          if (labelInput.trim()) {
            onEditLabels(card.id, [...card.labels, labelInput.trim()]);
            setLabelInput("");
            setEditingLabels(false);
          }
        }}
        className="rounded-[3px] bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
      >
        Add
      </button>
    </div>
  )}

  {/* Assignee input */}
  {editingAssignees && (
    <div className="mt-2 flex flex-col gap-1">
      <div className="flex gap-1">
        <input
          value={assigneeInput}
          onChange={(e) => {
            setAssigneeInput(e.target.value);
            setAssigneeError(null);
          }}
          placeholder="User ID"
          aria-invalid={assigneeError ? "true" : undefined}
          aria-describedby={assigneeError ? "assignee-error" : undefined}
          className="flex-1 rounded-[3px] border border-border/20 bg-background px-2 py-1 text-sm text-foreground outline-none placeholder:text-muted focus-visible:border-foreground focus-visible:outline-none"
        />
        <button
          onClick={addAssignee}
          className="rounded-[3px] bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        >
          Add
        </button>
      </div>
      {assigneeError ? (
        <p
          id="assignee-error"
          role="alert"
          className="text-xs font-medium text-error"
        >
          {assigneeError}
        </p>
      ) : null}
    </div>
  )}

  {/* Due date input */}
  {editingDueDate && (
    <div className="mt-2 flex gap-1">
      <input
        type="date"
        value={dueDate}
        onChange={(e) => setDueDate(e.target.value)}
        className="flex-1 rounded-[3px] border border-border/20 bg-background px-2 py-1 text-sm text-foreground outline-none placeholder:text-muted focus-visible:border-foreground focus-visible:outline-none"
      />
      <button
        onClick={() => {
          onEditDueDate(card.id, dueDate || null);
          setEditingDueDate(false);
        }}
        className="rounded-[3px] bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
      >
        Save
      </button>
    </div>
  )}
    </>
  );
}