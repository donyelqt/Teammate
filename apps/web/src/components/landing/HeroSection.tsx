import Link from "next/link";

import { BoardPreview } from "./BoardPreview";
import { HeroField } from "./HeroField";
import { PRIMARY_BUTTON } from "./LandingPrimitives";

export function HeroSection() {
  return (
    <section data-hero-pin className="relative isolate border-b border-[var(--color-border)]">
      <HeroField />
      <p
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-full z-0 mt-[0.08em] hidden text-center text-[clamp(4.5rem,13vw,11rem)] leading-[0.78] font-bold tracking-[-0.05em] whitespace-nowrap text-[var(--color-foreground)] select-none min-[1024px]:block"
      >
        <span className="opacity-[0.2]">Teammate</span><span className="text-[var(--color-primary)]">.</span>
      </p>
      <div className="relative z-10 mx-auto grid w-[min(1240px,calc(100%-64px))] gap-12 pt-12 pb-12 sm:pt-16 sm:pb-16 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:items-start lg:gap-14">
        <div data-hero-copy>
          <h1 className="max-w-[14ch] text-[clamp(3rem,5.2vw,4.75rem)] leading-[0.99] font-bold tracking-[-0.052em] text-balance">
            Change a card. It is already there.
          </h1>
          <p className="mt-6 max-w-[39ch] text-lg leading-[1.5] tracking-[-0.015em] text-[var(--color-muted)] sm:text-[19px]">
            A kanban board for two people editing one card.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-5">
            <Link href="/sign-in" className={PRIMARY_BUTTON}>
              Start a board
            </Link>
            <a
              href="#sync"
              className="inline-flex min-h-11 items-center border-b border-[var(--color-border)]/30 text-sm font-medium transition-colors duration-150 ease-out hover:border-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            >
              See the sync
            </a>
          </div>
          <p className="mt-4 text-[13px] text-[var(--color-muted)]">
            Changes land under 400 milliseconds, without a refresh.
          </p>
        </div>

        <BoardPreview />
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-[4%] z-20 hidden flex-col items-center min-[1024px]:flex"
      >
        <p
          data-hero-stage-1
          className="text-[15px] font-medium text-[var(--color-muted)]"
        >
          Watch this card move.
        </p>
        <p
          data-hero-stage-2
          className="absolute text-[15px] font-medium text-[var(--color-muted)]"
        >
          Saving 1. Then Synced — in both windows.
        </p>
      </div>
    </section>
  );
}
