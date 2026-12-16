const SYNC_STEPS = [
  {
    time: "00:00",
    title: "The connection drops",
    body: "Keep typing. The board does not wait for the server.",
    width: "22%",
    accent: false,
  },
  {
    time: "00:07",
    title: "The queue grows",
    body: "Twenty edits sit in the local queue, in the order you made them.",
    width: "64%",
    accent: true,
  },
  {
    time: "01:00",
    title: "The connection returns",
    body: "The queue drains with backoff. Echoes are dropped by id.",
    width: "64%",
    accent: true,
  },
  {
    time: "01:00",
    title: "The board is current",
    body: "Twenty edits delivered. No duplicate rows, no lost work.",
    width: "100%",
    accent: false,
  },
] as const;

export function ClockSection() {
  return (
    <section
      data-clock-pin
      aria-labelledby="clock-heading"
      className="border-b border-[var(--color-foreground)] bg-[var(--color-background)]"
    >
      <div className="relative mx-auto flex h-[100svh] w-[min(1240px,calc(100%-64px))] flex-col justify-center py-6">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-16">
          <h2
            id="clock-heading"
            data-motion-heading
            className="max-w-[16ch] text-[clamp(1.75rem,3.4vw,3rem)] leading-[1.02] font-bold tracking-[-0.04em] text-balance"
          >
            The queue holds what the network drops.
          </h2>
          <div className="flex items-end gap-4">
            <p className="max-w-[46ch] text-[13px] leading-[1.5] tracking-[-0.012em] text-[var(--color-muted)] sm:text-[15px]">
              Edits queue in the browser while the connection is gone.
              When it returns, the queue drains in order and the server
              sees each edit once. A 60 second outage with 20 queued
              edits ends the same way: nothing lost, nothing duplicated.
            </p>
            <p className="shrink-0 font-mono text-[11px] tracking-[0.06em] text-[var(--color-faint)] uppercase">
              Queue
            </p>
          </div>
        </div>

        <div className="mt-8 flex items-baseline justify-between border-t border-[var(--color-foreground)] pt-4">
          <p className="font-mono text-[10px] tracking-[0.14em] text-[var(--color-faint)] uppercase">
            Elapsed
          </p>
          <p
            data-clock-label
            aria-live="polite"
            className="font-mono text-[clamp(1.5rem,3vw,2.25rem)] leading-none font-medium tracking-[-0.02em] text-[var(--color-foreground)] [font-variant-numeric:tabular-nums]"
          >
            <span className="motion-reduce:hidden">00:00</span>
            <span className="hidden motion-reduce:inline">00:00 → 01:00</span>
          </p>
        </div>

        <div
          role="img"
          aria-label="Timeline. At zero seconds the connection drops while you keep editing. At seven seconds twenty edits sit in the local queue. At one minute the connection returns. The queue drains and each edit is delivered once."
          className="mt-6 grid grid-cols-2 border-t border-[var(--color-rule)] lg:grid-cols-4"
        >
          {SYNC_STEPS.map((step, index) => (
            <div
              key={step.time + step.title}
              data-clock-step
              className={`py-4 pr-4 sm:py-[22px] sm:pr-6 ${
                index < SYNC_STEPS.length - 1
                  ? "border-b border-r border-[var(--color-rule)] lg:border-b-0"
                  : "border-b border-[var(--color-rule)] lg:border-b-0"
              }`}
            >
              <span
                data-clock-time
                className="block font-mono text-[11px] text-[var(--color-primary)] [font-variant-numeric:tabular-nums] sm:text-[12px]"
              >
                {step.time}
              </span>
              <h3 className="mt-3 text-[13px] leading-[1.25] font-bold tracking-[-0.02em] sm:mt-[22px] sm:text-base">
                {step.title}
              </h3>
              <p className="mt-1.5 hidden max-w-[26ch] text-sm leading-[1.5] text-[var(--color-muted)] sm:block">
                {step.body}
              </p>
              <span
                aria-hidden="true"
                className="mt-3 block h-[3px] bg-[var(--color-rule)] sm:mt-5"
              >
                <span
                  data-clock-bar
                  style={{ width: step.width }}
                  className={`block h-[3px] origin-left will-change-transform ${step.accent ? "bg-[var(--color-primary)]" : "bg-[var(--color-foreground)]"}`}
                />
              </span>
            </div>
          ))}
        </div>

        <p className="mt-6 hidden items-baseline gap-2.5 text-sm text-[var(--color-muted)] sm:flex">
          <span className="font-medium text-[var(--color-foreground)]">
            What you see is the queue’s report.
          </span>
          Saving, offline, and conflict are states the badge names, not
          guesses the UI makes.
        </p>
      </div>
    </section>
  );
}
