import { SyncWindow } from "./SyncWindow";

export function SyncSection() {
  return (
    <section
      id="sync"
      data-sync-pin
      className="border-b border-[var(--color-foreground)] bg-[var(--color-wash)]"
    >
      <div className="mx-auto flex min-h-svh w-[min(1240px,calc(100%-64px))] flex-col justify-center py-14 sm:py-16">
        <div className="grid gap-4 lg:grid-cols-2 lg:items-end lg:gap-16">
          <h2 data-motion-heading className="max-w-[16ch] text-[clamp(30px,3.4vw,48px)] leading-[1.02] font-bold tracking-[-0.04em] text-balance">
            Two windows. One move.
          </h2>
          <p className="max-w-[50ch] text-[15px] leading-[1.55] tracking-[-0.012em] text-[var(--color-muted)] sm:text-[17px]">
            Keep scrolling. The card moves in both windows, and the badge
            reports the write.
          </p>
        </div>

        <div className="mt-8 grid flex-1 items-center gap-8 sm:mt-10 lg:mt-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-14">
          <div>
            <div className="sync-cap-wrap relative h-[150px] motion-reduce:h-auto sm:h-[138px]">
              <div data-sync-caption className="sync-cap absolute inset-0 motion-reduce:static motion-reduce:mb-6">
                <span className="font-mono text-[13px] font-medium text-[var(--color-primary)] [font-variant-numeric:tabular-nums]">
                  1
                </span>
                <h3 className="mt-2 max-w-[18ch] text-[clamp(24px,2.6vw,36px)] leading-[1.08] font-bold tracking-[-0.035em] text-balance">
                  One move starts.
                </h3>
                <p className="mt-2.5 max-w-[38ch] text-[15px] leading-[1.55] text-[var(--color-muted)]">
                  Scroll, and the card leaves In progress in both windows
                  at once.
                </p>
              </div>
              <div data-sync-caption className="sync-cap absolute inset-0 motion-reduce:static motion-reduce:mb-6">
                <span className="font-mono text-[13px] font-medium text-[var(--color-primary)] [font-variant-numeric:tabular-nums]">
                  2
                </span>
                <h3 className="mt-2 max-w-[22ch] text-[clamp(24px,2.6vw,36px)] leading-[1.08] font-bold tracking-[-0.035em] text-balance">
                  Saving in both windows.
                </h3>
                <p className="mt-2.5 max-w-[38ch] text-[15px] leading-[1.55] text-[var(--color-muted)]">
                  The badge reports the write while it is in flight.
                </p>
              </div>
              <div data-sync-caption className="sync-cap absolute inset-0 motion-reduce:static motion-reduce:mb-6">
                <span className="font-mono text-[13px] font-medium text-[var(--color-primary)] [font-variant-numeric:tabular-nums]">
                  3
                </span>
                <h3 className="mt-2 max-w-[20ch] text-[clamp(24px,2.6vw,36px)] leading-[1.08] font-bold tracking-[-0.035em] text-balance">
                  Done, everywhere.
                </h3>
                <p className="mt-2.5 max-w-[38ch] text-[15px] leading-[1.55] text-[var(--color-muted)]">
                  Same card, same column, in both windows. Scroll back
                  to rewind.
                </p>
              </div>
            </div>
            <p className="mt-2 hidden font-mono text-[11px] tracking-[0.14em] text-[var(--color-faint)] uppercase motion-reduce:hidden lg:block">
              Keep scrolling — the act scrubs both ways
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-5">
            <SyncWindow label="Your window" />
            <SyncWindow label="Their window" />
          </div>
        </div>

        <p className="sr-only" role="status">
          Scrolling scrubs the card from In progress to Done in both
          windows. Scrolling back reverses the move.
        </p>
        <p className="mt-8 flex items-center gap-2.5 text-[12px] text-[var(--color-faint)]">
          <span
            aria-hidden="true"
            className="inline-block h-px w-[18px] bg-[var(--color-rule-strong)]"
          />
          A simulation of the sync loop, not a live connection.
        </p>
      </div>
      <noscript>
        <style>{`.sync-cap-wrap{height:auto!important}.sync-cap{position:static!important;margin-bottom:22px}[data-sync-card-from]{display:none!important}`}</style>
      </noscript>
    </section>
  );
}
