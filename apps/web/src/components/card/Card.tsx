"use client";
import { useCallback, useRef, useState } from "react";
import type { Card } from "@/../lib/cards/cardReducer";
import { isCardId, type CardId, type CommentId, type UserId } from "@teammate/shared";

import type { CardComment } from "@/lib/cards/commentReducer";
import { Comments } from "./Comments";
import { CardMeta } from "./CardMeta";
import { CardEditors } from "./CardEditors";
interface CardItemProps {
  card: Card;
  editing: boolean;
  editTitle: string;
  onEditStart: (card: Card) => void;
  onEditChange: (title: string) => void;
  onEditSave: () => void;
  onEditCancel: () => void;
  onDelete: (card: Card) => void;
  onDragStart: (id: CardId) => void;
  onDragOver: (id: CardId) => void;
  onDragLeave: () => void;
  onDrop: (draggedId: CardId, targetId: CardId) => void;
  isDraggingOver: boolean;
  isPending: boolean;
  onEditLabels: (cardId: CardId, labels: string[]) => void;
  onEditAssignees: (cardId: CardId, assignee_ids: UserId[]) => void;
  onEditDueDate: (cardId: CardId, due_at: string | null) => void;
  presence: string[];
  comments: readonly CardComment[];
  currentUserId: UserId | null;
  onAddComment: (body: string) => void;
  onDeleteComment: (commentId: CommentId) => void;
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
  const [commentsOpen, setCommentsOpen] = useState(false);

  const handleEditStart = useCallback(() => {
    onEditStart(card);
  }, [card, onEditStart]);

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", card.id);
        onDragStart(card.id);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        onDragOver(card.id);
      }}
      onDragLeave={() => {
        onDragLeave();
      }}
      onDrop={(e) => {
        // The drag payload crosses a trust boundary: another page or a
        // tampered transfer can put any string there. Only a card id that
        // verifies reaches the reorder handler. A payload that does not
        // verify is dropped rather than falling back to this card's id,
        // which would disguise a foreign drop as a self-drop and make the
        // board's handler no-op silently.
        const raw = e.dataTransfer.getData("text/plain");
        if (!isCardId(raw)) return;
        onDrop(raw, card.id);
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

      <CardMeta card={card} />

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

      <CardEditors
        card={card}
        onEditLabels={onEditLabels}
        onEditAssignees={onEditAssignees}
        onEditDueDate={onEditDueDate}
      />
    </div>
  );
}

