import {
  Avatar,
  CalendarIcon,
  CommentIcon,
} from "./LandingPrimitives";

export function BoardPreview() {
  return (
    <div
      role="img"
      data-hero-board
      aria-label="Example Teammate board with three lists, labels, assignees, due dates, comments, and a live editing mark on one card."
      className="overflow-hidden rounded-[8px] border border-[var(--color-rule-strong)] bg-[var(--color-background)] shadow-[0_1px_0_rgba(23,22,20,0.04)]"
    >
      <div className="flex h-[46px] items-center gap-2.5 border-b border-[var(--color-rule)] px-3.5 text-[12px] font-medium tracking-[-0.005em]">
        <span
          aria-hidden="true"
          className="hidden min-[700px]:grid size-4 content-center justify-center gap-[2px] rounded-[3px] border border-[var(--color-rule-strong)] [grid-template-columns:repeat(3,3px)]"
        >
          <span aria-hidden="true" className="block h-2 w-[3px] rounded-[1px] bg-[var(--color-rule-strong)]" />
          <span aria-hidden="true" className="block h-2 w-[3px] rounded-[1px] bg-[var(--color-rule-strong)]" />
          <span aria-hidden="true" className="block h-2 w-[3px] rounded-[1px] bg-[var(--color-rule-strong)]" />
        </span>
        <span>Launch</span>
        <span aria-hidden="true" className="text-[var(--color-rule-strong)]">
          /
        </span>
        <span className="text-[var(--color-faint)]">Product</span>
        <div className="ml-auto flex items-center gap-2.5">
          <span className="flex">
            <Avatar initials="ar" />
            <span className="-ml-1.5">
              <Avatar initials="km" tone="light" />
            </span>
            <span className="-ml-1.5">
              <Avatar initials="jd" tone="red" />
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap text-[var(--color-primary)]">
            <span aria-hidden="true" className="size-1 rounded-full bg-current" />
            2 editing
          </span>
        </div>
      </div>

      <div className="grid gap-2.5 bg-[var(--color-wash)] p-3 min-[680px]:grid-cols-3">
        <section aria-label="Now" className="min-w-0">
          <div className="flex items-center justify-between gap-1.5 px-0.5 pb-2">
            <h3 className="text-[11.5px] font-bold tracking-[-0.005em]">Now</h3>
            <span className="font-mono text-[9px] font-normal text-[var(--color-faint)]">
              2
            </span>
          </div>
          <article data-hero-card className="rounded border border-[var(--color-primary)] bg-[var(--color-background)] p-[9px] shadow-[0_0_0_1px_var(--color-primary),0_1px_1px_rgba(23,22,20,0.03)]">
            <div className="mb-1.5 flex flex-wrap gap-1">
              <span className="inline-flex h-4 items-center rounded-[2px] border border-[var(--color-red-soft)] bg-[var(--color-red-wash)] px-1.5 text-[9.5px] leading-none font-medium text-[var(--color-primary)]">
                sync
              </span>
              <span className="inline-flex h-4 items-center rounded-[2px] border border-[var(--color-rule)] bg-[var(--color-wash)] px-1.5 text-[9.5px] leading-none font-medium text-[var(--color-muted)]">
                backend
              </span>
            </div>
            <h4 className="text-[12px] leading-[1.35] font-medium tracking-[-0.008em]">
              Drain the offline queue on reconnect
            </h4>
            <span className="mt-[7px] inline-flex items-center gap-1 text-[9px] tracking-[-0.005em] text-[var(--color-primary)]">
              <span aria-hidden="true" className="size-1 rounded-full bg-current" />
              ar is editing
            </span>
            <div data-hero-card-meta className="mt-2 flex items-center gap-2 text-[9.5px] text-[var(--color-faint)]">
              <span className="inline-flex items-center gap-[3px] whitespace-nowrap text-[var(--color-muted)]">
                <CalendarIcon />
                Today
              </span>
              <span className="inline-flex items-center gap-[3px]">
                <CommentIcon />4
              </span>
              <span className="ml-auto">
                <Avatar initials="ar" size="xs" />
              </span>
            </div>
          </article>
          <article className="mt-[7px] rounded border border-[var(--color-rule)] bg-[var(--color-background)] p-[9px] shadow-[0_1px_1px_rgba(23,22,20,0.03)]">
            <div className="mb-1.5 flex flex-wrap gap-1">
              <span className="inline-flex h-4 items-center rounded-[2px] border border-[var(--color-rule)] bg-[var(--color-wash)] px-1.5 text-[9.5px] leading-none font-medium text-[var(--color-muted)]">
                board
              </span>
            </div>
            <h4 className="text-[12px] leading-[1.35] font-medium tracking-[-0.008em]">
              Add a WIP limit per list
            </h4>
            <div className="mt-2 flex items-center gap-2 text-[9.5px] text-[var(--color-faint)]">
              <span className="text-[var(--color-muted)]">Sep 18</span>
              <span className="ml-auto">
                <Avatar initials="km" tone="light" size="xs" />
              </span>
            </div>
          </article>
        </section>

        <section aria-label="Next" className="min-w-0">
          <div className="flex items-center justify-between gap-1.5 px-0.5 pb-2">
            <h3 className="text-[11.5px] font-bold tracking-[-0.005em]">Next</h3>
            <span className="font-mono text-[9px] font-normal text-[var(--color-faint)]">
              2
            </span>
          </div>
          <article className="rounded border border-[var(--color-rule)] bg-[var(--color-background)] p-[9px] shadow-[0_1px_1px_rgba(23,22,20,0.03)]">
            <div className="mb-1.5 flex flex-wrap gap-1">
              <span className="inline-flex h-4 items-center rounded-[2px] border border-[var(--color-rule)] bg-[var(--color-wash)] px-1.5 text-[9.5px] leading-none font-medium text-[var(--color-muted)]">
                presence
              </span>
            </div>
            <h4 className="text-[12px] leading-[1.35] font-medium tracking-[-0.008em]">
              Presence clears two minutes after exit
            </h4>
            <div className="mt-2 flex items-center gap-2 text-[9.5px] text-[var(--color-faint)]">
              <span className="inline-flex items-center gap-[3px]">
                <CommentIcon />2
              </span>
              <span className="ml-auto">
                <Avatar initials="jd" tone="red" size="xs" />
              </span>
            </div>
          </article>
          <article className="mt-[7px] rounded border border-[var(--color-rule)] bg-[var(--color-background)] p-[9px] shadow-[0_1px_1px_rgba(23,22,20,0.03)]">
            <div className="mb-1.5 flex flex-wrap gap-1">
              <span className="inline-flex h-4 items-center rounded-[2px] border border-[var(--color-red-soft)] bg-[var(--color-red-wash)] px-1.5 text-[9.5px] leading-none font-medium text-[var(--color-primary)]">
                sync
              </span>
            </div>
            <h4 className="text-[12px] leading-[1.35] font-medium tracking-[-0.008em]">
              Show the saving badge during a write
            </h4>
            <div className="mt-2 flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--color-red-soft)] bg-[var(--color-red-wash)] px-1.5 py-0.5 text-[9px] font-medium text-[var(--color-primary)]">
                <span aria-hidden="true" className="size-1 rounded-full bg-current" />
                Saving 1
              </span>
              <span className="ml-auto">
                <Avatar initials="ar" size="xs" />
              </span>
            </div>
          </article>
        </section>

        <section aria-label="Done" className="min-w-0">
          <div className="flex items-center justify-between gap-1.5 px-0.5 pb-2">
            <h3 className="text-[11.5px] font-bold tracking-[-0.005em]">Done</h3>
            <span className="font-mono text-[9px] font-normal text-[var(--color-faint)]">
              2
            </span>
          </div>
          <article className="rounded border border-[var(--color-rule)] bg-[var(--color-background)] p-[9px] shadow-[0_1px_1px_rgba(23,22,20,0.03)]">
            <h4 className="text-[12px] leading-[1.35] font-medium tracking-[-0.008em] text-[var(--color-muted)]">
              Write the reconnect test
            </h4>
            <div className="mt-2 flex items-center gap-2 text-[9.5px] text-[var(--color-faint)]">
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                className="size-2.5 text-[var(--color-muted)]"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <path d="M3.5 8.5l3 3 6-7" />
              </svg>
              <span className="ml-auto">
                <Avatar initials="km" tone="light" size="xs" />
              </span>
            </div>
          </article>
          <article className="mt-[7px] rounded border border-[var(--color-rule)] bg-[var(--color-background)] p-[9px] shadow-[0_1px_1px_rgba(23,22,20,0.03)]">
            <h4 className="text-[12px] leading-[1.35] font-medium tracking-[-0.008em] text-[var(--color-muted)]">
              Keyboard shortcut for quick add
            </h4>
            <div className="mt-2 flex items-center gap-2 text-[9.5px] text-[var(--color-faint)]">
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                className="size-2.5 text-[var(--color-muted)]"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <path d="M3.5 8.5l3 3 6-7" />
              </svg>
              <span className="ml-auto">
                <Avatar initials="ar" size="xs" />
              </span>
            </div>
          </article>
        </section>
      </div>

      <div className="flex h-[34px] items-center gap-3 border-t border-[var(--color-rule)] px-3.5 text-[9.5px] tracking-[-0.005em] text-[var(--color-faint)]">
        <span className="inline-flex items-center gap-1 text-[var(--color-muted)]">
          <span aria-hidden="true" className="size-[5px] rounded-full bg-[var(--color-muted)]" />
          Synced
        </span>
        <span>2 online</span>
        <span className="ml-auto">last write just now</span>
      </div>
    </div>
  );
}
