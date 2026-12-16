import { useCallback } from "react";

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
