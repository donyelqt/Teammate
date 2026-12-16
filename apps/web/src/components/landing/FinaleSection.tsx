import Link from "next/link";

import { HeroField } from "./HeroField";
import { PRIMARY_BUTTON } from "./LandingPrimitives";

export function FinaleSection() {
  return (
    <section className="relative isolate overflow-hidden border-b border-[var(--color-border)]">
      <div data-finale-parallax className="absolute inset-0 scale-[1.15] will-change-transform">
        <HeroField />
      </div>
      <div data-reveal className="relative mx-auto w-full max-w-[1240px] px-5 py-16 sm:px-8 sm:py-20">
        <h2 data-motion-heading className="max-w-[14ch] text-[clamp(2.5rem,4.8vw,4rem)] leading-[0.98] font-bold tracking-[-0.05em] text-balance">
          Put the next card on the board.
        </h2>
        <p className="mt-5 max-w-[42ch] text-[15.5px] leading-[1.6] text-[var(--color-muted)]">
          Start with one board. Invite the room when it is ready.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-4">
          <Link href="/sign-in" className={PRIMARY_BUTTON}>
            Start a board
          </Link>
          <span className="text-xs text-[var(--color-muted)]">
            Sign in with a one-time email code.
          </span>
        </div>
      </div>
    </section>
  );
}
