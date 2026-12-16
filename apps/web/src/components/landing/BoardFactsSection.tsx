import { Avatar, CalendarIcon } from "./LandingPrimitives";

const CARD_FACTS = [
  {
    title: "Labels, owners, and dates",
    body: "Free-form labels, one assignee, and a due date live on the row. Drag the card and the record moves with it.",
  },
  {
    title: "Comments stay with the card",
    body: "Threads open inside the card, so the reason for a change sits next to the change. No separate document to keep in step.",
  },
  {
    title: "Presence has a short memory",
    body: "See who is inside a card while they edit. The mark clears two minutes after they leave, so stale hands do not linger.",
  },
  {
    title: "Activity keeps the receipts",
    body: "The panel holds the last 50 events with the actor, the action, and the target. Reconstruct a decision without asking around.",
  },
] as const;

export function BoardFactsSection() {
  return (
    <section id="board" className="border-b border-[var(--color-foreground)]">
      <div className="mx-auto w-[min(1240px,calc(100%-64px))] py-[88px]">
        <h2
          data-motion-heading
          className="max-w-[16ch] text-[clamp(34px,3.4vw,48px)] leading-[1.02] font-bold tracking-[-0.04em] text-balance"
        >
          A card is a small, complete record.
        </h2>
        <p className="mt-5 max-w-[52ch] text-[16px] leading-[1.6] text-[var(--color-muted)] sm:text-[17px]">
          The title is the least of it. Every card carries the label,
          the owner, the date, the conversation, and the person inside
          it.
        </p>

        <div className="relative mx-auto mt-14 max-w-[880px] pb-[12vh]">
          {CARD_FACTS.map((fact, index) => (
            <article
              key={fact.title}
              data-board-panel
              className="sticky top-[12vh] mb-[16vh] flex min-h-[52vh] flex-col justify-center rounded-[6px] border border-[var(--color-foreground)] bg-[var(--color-surface)] p-6 shadow-[10px_10px_0_0_var(--color-wash),10px_10px_0_1px_var(--color-rule)] motion-reduce:static sm:p-10 last:mb-0"
            >
              <span className="font-mono text-[12px] font-medium text-[var(--color-primary)] [font-variant-numeric:tabular-nums]">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-4 max-w-[20ch] text-[clamp(28px,3.4vw,44px)] leading-[1.05] font-bold tracking-[-0.04em] text-balance">
                {fact.title}
              </h3>
              <p className="mt-4 max-w-[52ch] text-[16px] leading-[1.6] text-[var(--color-muted)] sm:text-[17px]">
                {fact.body}
              </p>

              {index === 0 ? (
                <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-[var(--color-rule)] pt-5 text-[12px] text-[var(--color-muted)]">
                  <span className="inline-flex h-5 items-center rounded-[3px] border border-[var(--color-red-soft)] bg-[var(--color-red-wash)] px-[7px] text-[10px] leading-none font-medium text-[var(--color-primary)]">
                    sync
                  </span>
                  <span className="inline-flex h-5 items-center rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-wash)] px-[7px] text-[10px] leading-none font-medium text-[var(--color-muted)]">
                    backend
                  </span>
                  <span className="inline-flex h-5 items-center rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-wash)] px-[7px] text-[10px] leading-none font-medium text-[var(--color-muted)]">
                    priority
                  </span>
                  <span className="ml-auto inline-flex items-center gap-1.5">
                    <Avatar initials="ar" tone="red" size="xs" />
                    <CalendarIcon />
                    Due today
                  </span>
                </div>
              ) : null}
              {index === 1 ? (
                <div className="mt-8 flex flex-wrap items-center gap-2.5 border-t border-[var(--color-rule)] pt-5 text-[12px] text-[var(--color-muted)]">
                  <span className="flex">
                    <Avatar initials="ar" size="xs" />
                    <span className="-ml-1.5">
                      <Avatar initials="km" tone="light" size="xs" />
                    </span>
                  </span>
                  <span className="text-[var(--color-primary)]">
                    ar is editing
                  </span>
                  <span className="ml-auto">4 comments</span>
                </div>
              ) : null}
              {index === 2 ? (
                <div className="mt-8 border-t border-[var(--color-rule)] pt-5">
                  <p className="max-w-[34ch] text-[18px] leading-[1.3] font-bold tracking-[-0.02em]">
                    Drain the offline queue on reconnect
                  </p>
                  <p className="mt-1.5 text-[12px] text-[var(--color-faint)]">
                    Replay queued mutations in order, drop the echoes,
                    and keep the badge truthful while the request is in
                    flight.
                  </p>
                </div>
              ) : null}
              {index === 3 ? (
                <div className="mt-8 flex flex-wrap items-baseline gap-2.5 border-t border-[var(--color-rule)] pt-5 text-[12px] text-[var(--color-muted)]">
                  <span className="font-mono text-[11px] tracking-[0.14em] text-[var(--color-faint)] uppercase">
                    Activity
                  </span>
                  <span>Last 50 events — actor, action, target.</span>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
