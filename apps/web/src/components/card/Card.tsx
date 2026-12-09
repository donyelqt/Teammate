"use client";
import { useCallback, useRef, useState } from "react";
import type { Card } from "@/../lib/cards/cardReducer";

import type { CardComment } from "@/lib/cards/commentRepository";
import { Comments } from "./Comments";
interface CardItemProps {
  card: Card;
  editing: boolean;
  editTitle: string;
  onEditStart: (card: Card) => void;
  onEditChange: (title: string) => void;
  onEditSave: () => void;
  onEditCancel: () => void;
  onDelete: (card: Card) => void;
  onDragStart: (id: string) => void;
  onDragOver: (id: string) => void;
  onDragLeave: () => void;
  onDrop: (draggedId: string, targetId: string) => void;
  isDraggingOver: boolean;
  isPending: boolean;
  onEditLabels: (cardId: string, labels: string[]) => void;
  onEditAssignees: (cardId: string, assignee_ids: string[]) => void;
  onEditDueDate: (cardId: string, due_at: string | null) => void;
  presence: string[];
  comments: CardComment[];
  currentUserId: string | null;
  onAddComment: (body: string) => void;
  onDeleteComment: (commentId: string) => void;
}
export function CardItem({
  card,
  editing,
  editTitle,
  onEditStart,
  onEditChange,
  onEditSave,
  onEditCancel,
  onDelete,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  isDraggingOver,
  isPending,
  onEditLabels,
  onEditAssignees,
  onEditDueDate,
  presence,
  comments,
  currentUserId,
  onAddComment,
  onDeleteComment,
}: CardItemProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [editingLabels, setEditingLabels] = useState(false);
  const [editingAssignees, setEditingAssignees] = useState(false);
  const [editingDueDate, setEditingDueDate] = useState(false);
  const [labelInput, setLabelInput] = useState("");
  const [assigneeInput, setAssigneeInput] = useState("");
  const [dueDate, setDueDate] = useState(card.due_at || "");
  const [commentsOpen, setCommentsOpen] = useState(false);

  const handleEditStart = useCallback(() => {
    onEditStart(card);
  }, [card, onEditStart]);

  return (
    <div
      draggable
      onDragStart={() => onDragStart(card.id)}
      onDragOver={(e) => {
        e.preventDefault();
        onDragOver(card.id);
      }}
      onDragLeave={() => {
        onDragLeave();
      }}
      onDrop={() => {
        onDrop(card.id, card.id);
      }}
      className={`group relative cursor-grab rounded-[3px] border border-border/15 bg-surface p-3 transition-[border-color,opacity] duration-150 ease-out hover:border-border/30 active:cursor-grabbing ${
        isDraggingOver ? "ring-2 ring-accent ring-offset-2" : ""
      } ${isPending ? "opacity-60" : ""}`}
    >
      {editing ? (
        <input
          ref={inputRef}
          value={editTitle}
          onChange={(e) => onEditChange(e.target.value)}
          onBlur={onEditSave}
          onKeyDown={(e) => {
            if (e.key === "Enter") onEditSave();
            if (e.key === "Escape") onEditCancel();
          }}
          className="w-full rounded-[3px] border border-border bg-background px-2 py-1 text-sm font-medium text-foreground outline-none focus:border-foreground focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2"
          autoFocus
        />
      ) : (
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={handleEditStart}
            className="flex-1 cursor-pointer text-left text-sm leading-[1.4] font-semibold text-surface-foreground transition-colors duration-150 ease-out hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
          >
            {card.title}
          </button>
          {presence && presence.length > 0 ? (
            <span
              className="flex shrink-0 -space-x-1 pt-0.5"
              aria-label={`${presence.join(", ")} editing`}
            >
              {presence.map((p, i) => (
                <span
                  key={i}
                  className="grid size-5 place-items-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground"
                >
                  {p.slice(0, 2).toUpperCase()}
                </span>
              ))}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => onDelete(card)}
            className="grid size-6 shrink-0 place-items-center rounded-[3px] text-muted opacity-0 transition-[opacity,transform] duration-150 ease-out hover:text-error active:scale-[0.97] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100"
            aria-label="Delete card"
          >
            ×
          </button>
        </div>
      )}

      {/* Meta */}
      {(card.labels?.length ?? 0) + (card.assignee_ids?.length ?? 0) > 0 || card.due_at ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {card.labels?.map((label, i) => (
            <span key={i} className="inline-flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              {label}
            </span>
          ))}
          {card.due_at ? (
            <span>Due {new Date(card.due_at).toLocaleDateString()}</span>
          ) : null}
          {(card.assignee_ids?.length ?? 0) > 0 ? (
            <span className="ml-auto flex -space-x-1">
              {card.assignee_ids.map((assigneeId, i) => (
                <span
                  key={i}
                  className="grid size-5 place-items-center rounded-full border border-border/20 bg-surface-2 text-[9px] font-bold text-foreground"
                >
                  {String(assigneeId).slice(0, 2).toUpperCase()}
                </span>
              ))}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Comments */}
      <div className="mt-2 border-t border-border/10 pt-2">
        <button
          type="button"
          onClick={() => setCommentsOpen((v) => !v)}
          aria-expanded={commentsOpen}
          className="text-xs font-medium text-muted transition-colors duration-150 ease-out hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        >
          {comments.length === 0 ? "Add a comment" : `${comments.length} comments`}
        </button>
        {commentsOpen ? (
          <Comments
            cardId={card.id}
            comments={comments}
            currentUserId={currentUserId}
            onAdd={onAddComment}
            onDelete={onDeleteComment}
          />
        ) : null}
      </div>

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
                onEditLabels(card.id, [...(card.labels ?? []), labelInput.trim()]);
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
        <div className="mt-2 flex gap-1">
          <input
            value={assigneeInput}
            onChange={(e) => setAssigneeInput(e.target.value)}
            placeholder="User ID"
            className="flex-1 rounded-[3px] border border-border/20 bg-background px-2 py-1 text-sm text-foreground outline-none placeholder:text-muted focus-visible:border-foreground focus-visible:outline-none"
          />
          <button
            onClick={() => {
              if (assigneeInput.trim()) {
                onEditAssignees(card.id, [
                  ...(card.assignee_ids ?? []),
                  assigneeInput.trim(),
                ]);
                setAssigneeInput("");
                setEditingAssignees(false);
              }
            }}
            className="rounded-[3px] bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
          >
            Add
          </button>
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
    </div>
  );
}

interface AddCardProps {
  adding: boolean;
  addTitle: string;
  onAddStart: () => void;
  onAddChange: (title: string) => void;
  onAddSubmit: () => void;
  onAddCancel: () => void;
}

export function AddCard({
  adding,
  addTitle,
  onAddStart,
  onAddChange,
  onAddSubmit,
  onAddCancel,
}: AddCardProps) {
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        onAddSubmit();
      } else if (e.key === "Escape") {
        e.preventDefault();
        onAddCancel();
      }
    },
    [onAddSubmit, onAddCancel],
  );

  if (!adding) {
    return (
      <button
        type="button"
        onClick={() => {
          onAddStart();
          onAddChange("");
        }}
        className="flex h-9 w-full items-center rounded-[3px] px-2 text-[13px] font-medium text-muted transition-colors duration-150 ease-out hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
      >
        + Add a card
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-[3px] border border-border/20 bg-surface p-2">
      <input
        type="text"
        value={addTitle}
        onChange={(e) => onAddChange(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={onAddSubmit}
        placeholder="Enter a card title…"
        autoFocus
        className="w-full rounded-[3px] border border-border/20 bg-background px-2.5 py-1.5 text-sm font-medium text-foreground outline-none placeholder:text-muted focus:border-foreground focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2"
      />
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onAddCancel}
          className="inline-flex h-8 items-center rounded-[3px] px-2.5 text-xs font-medium text-muted transition-colors duration-150 ease-out hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onAddSubmit}
          className="inline-flex h-8 items-center rounded-[3px] bg-primary px-3 text-xs font-semibold text-primary-foreground transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        >
          Add
        </button>
      </div>
    </div>
  );
}
