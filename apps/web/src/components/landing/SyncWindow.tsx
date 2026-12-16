function MovingCard() {
  return (
    <article className="rounded border border-[var(--color-primary)] bg-[var(--color-background)] p-2 shadow-[0_0_0_1px_var(--color-primary)] sm:p-[9px]">
      <div className="mb-1.5 flex flex-wrap gap-1">
        <span className="inline-flex h-4 items-center rounded-[2px] border border-[var(--color-red-soft)] bg-[var(--color-red-wash)] px-1.5 text-[9.5px] leading-none font-medium text-[var(--color-primary)]">
          sync
        </span>
      </div>
      <h3 className="text-[11px] leading-[1.35] font-medium tracking-[-0.008em] sm:text-[12px]">
        Drain the offline queue
      </h3>
      <p className="mt-1.5 text-[9.5px] leading-[1.4] text-[var(--color-faint)]">
        ar is editing
      </p>
    </article>
  );
}

function StaticCardMini({
  title,
  tag,
  tagAccent = false,
  className = "",
}: {
  title: string;
  tag?: string;
  tagAccent?: boolean;
  className?: string;
}) {
  return (
    <article
      className={`rounded border border-[var(--color-rule)] bg-[var(--color-background)] p-2 shadow-[0_1px_1px_rgba(23,22,20,0.03)] sm:p-[9px] ${className}`}
    >
      {tag ? (
        <div className="mb-1.5 flex flex-wrap gap-1">
          <span
            className={`inline-flex h-4 items-center rounded-[2px] border px-1.5 text-[9.5px] leading-none font-medium ${
              tagAccent
                ? "border-[var(--color-red-soft)] bg-[var(--color-red-wash)] text-[var(--color-primary)]"
                : "border-[var(--color-rule)] bg-[var(--color-wash)] text-[var(--color-muted)]"
            }`}
          >
            {tag}
          </span>
        </div>
      ) : null}
      <h3 className="text-[11px] leading-[1.35] font-medium tracking-[-0.008em] sm:text-[12px]">
        {title}
      </h3>
    </article>
  );
}

export function SyncWindow({ label }: { label: string }) {
  return (
    <article
      aria-label={`${label} demo`}
      className="overflow-hidden rounded-md border border-[var(--color-rule-strong)] bg-[var(--color-background)]"
    >
      <div className="flex h-[42px] items-center gap-2.5 border-b border-[var(--color-rule)] px-3 sm:px-3.5">
        <span className="truncate text-[12.5px] font-medium">{label}</span>
        <span className="hidden text-[11px] text-[var(--color-faint)] min-[420px]:inline">
          Launch
        </span>
        <span className="ml-auto inline-flex items-center gap-[5px] rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-wash)] px-[7px] py-1 text-[10.5px] leading-none font-medium whitespace-nowrap text-[var(--color-muted)]">
          <span aria-hidden="true" className="size-[5px] rounded-full bg-current" />
          Synced
        </span>
      </div>

      <div className="grid grid-cols-[1.25fr_0.75fr] content-start gap-2 bg-[var(--color-wash)] p-2.5 sm:gap-3 sm:p-3.5">
        <section aria-label={`In progress in ${label}`} className="min-w-0">
          <span className="block px-0.5 pb-2 text-[11px] font-bold">
            In progress
          </span>
          <StaticCardMini tag="board" title="Add a WIP limit per list" />
          <div data-sync-card-from className="mt-[7px] motion-reduce:hidden">
            <MovingCard />
          </div>
        </section>

        <section aria-label={`Done in ${label}`} className="min-w-0">
          <span className="block px-0.5 pb-2 text-[11px] font-bold">Done</span>
          <StaticCardMini title="Write the reconnect test" />
          <StaticCardMini
            title="Keyboard shortcut for quick add"
            className="mt-[7px] hidden min-[480px]:block"
          />
          <div data-sync-card-to className="mt-[7px]">
            <MovingCard />
          </div>
        </section>
      </div>
    </article>
  );
}
