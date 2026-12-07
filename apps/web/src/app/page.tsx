import Link from "next/link";

const FEATURES = [
  {
    title: "Real-time sync",
    description:
      "Every card, comment, and label appears instantly across all windows. No refresh, no lag.",
  },
  {
    title: "Optimistic updates",
    description:
      "Changes apply locally first, then sync. Feels instant even on slow connections.",
  },
  {
    title: "Conflict resolution",
    description:
      "Concurrent edits are merged automatically. Last-write-wins with full audit trail.",
  },
  {
    title: "Presence indicators",
    description:
      "See who is editing which card in real time. Never step on each other's work.",
  },
  {
    title: "Activity history",
    description:
      "Every action is logged. Trace who changed what, when, and why. Full accountability.",
  },
  {
    title: "Workspace permissions",
    description:
      "Role-based access at the workspace level. Owners, admins, members, viewers.",
  },
] as const;

export default function Home() {
  return (
    <main
      id="main"
      className="min-h-screen bg-[var(--color-background)] text-[var(--color-foreground)]"
    >
      <header className="border-b border-[var(--color-border)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
          <span className="text-lg font-extrabold tracking-tight">
            Teammate
          </span>
          <Link
            href="/sign-in"
            className="text-sm font-medium text-[var(--color-muted)] underline decoration-[var(--color-muted)] decoration-1 underline-offset-4 transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] hover:decoration-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
          >
            Sign in
          </Link>
        </div>
      </header>

      <section className="border-b border-[var(--color-border)]">
        <div className="mx-auto max-w-5xl px-6 pt-16 pb-14 sm:pt-24 sm:pb-20">
          <h1 className="max-w-3xl text-5xl font-extrabold leading-[1.05] tracking-tight text-balance sm:text-7xl">
            The board your team already works on.
          </h1>
          <p className="mt-6 max-w-2xl text-xl font-medium text-[var(--color-muted)]">
            The kanban workspace for teams who need every card current right now.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Link
              href="/sign-in"
              className="inline-flex items-center rounded bg-[var(--color-primary)] px-6 py-3 text-sm font-bold text-[var(--color-primary-foreground)] transition-[opacity] duration-150 ease-out hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            >
              Start free
            </Link>
            <p className="text-sm text-[var(--color-muted)]">
              No ticket, no card, no ask required.
            </p>
          </div>
        </div>
      </section>

      <section className="border-b border-[var(--color-border)]">
        <div className="mx-auto max-w-5xl px-6 py-14 sm:py-16">
          <h2 className="text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">
            Everything your team needs
          </h2>
          <div className="mt-10">
            {FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="grid grid-cols-1 gap-1 border-t border-[var(--color-border)] py-5 first:border-t-0 sm:grid-cols-[1fr_2fr] sm:gap-8"
              >
                <h3 className="text-base font-bold tracking-tight text-[var(--color-foreground)]">
                  {feature.title}
                </h3>
                <p className="text-base text-[var(--color-muted)]">
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-[var(--color-surface-2)]">
        <div className="mx-auto max-w-5xl px-6 py-16 sm:py-20">
          <h2 className="text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">
            Put the board to work
          </h2>
          <p className="mt-4 max-w-2xl text-lg text-[var(--color-muted)]">
            Teammate is ready for the work your team is doing today.
          </p>
          <Link
            href="/sign-in"
            className="mt-8 inline-flex items-center rounded bg-[var(--color-primary)] px-8 py-4 text-base font-bold text-[var(--color-primary-foreground)] transition-[opacity] duration-150 ease-out hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
          >
            Create your first board
          </Link>
        </div>
      </section>

      <footer className="border-t border-[var(--color-border)]">
        <div className="mx-auto max-w-5xl px-6 py-8">
          <p className="text-sm text-[var(--color-muted)]">
            Teammate. Real-time collaborative kanban for engineering teams.
          </p>
        </div>
      </footer>
    </main>
  );
}