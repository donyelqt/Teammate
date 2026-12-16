import type { Card } from "@/../lib/cards/cardReducer";

export function CardMeta({ card }: { card: Card }) {
  return (card.labels?.length ?? 0) + (card.assignee_ids?.length ?? 0) > 0 ||
    card.due_at ? (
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
  ) : null;
}
