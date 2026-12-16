"use client";

import Link from "next/link";
import type { CSSProperties } from "react";

import { HeroField } from "@/components/landing/HeroField";
import { LandingMotion } from "@/components/landing/LandingMotion";
import { BoardPreview } from "@/components/landing/BoardPreview";
import { FinaleSection } from "@/components/landing/FinaleSection";
import { AccessSection } from "@/components/landing/AccessSection";
import { BoardFactsSection } from "@/components/landing/BoardFactsSection";
import { ClockSection } from "@/components/landing/ClockSection";
import { SyncSection } from "@/components/landing/SyncSection";
import { PRIMARY_BUTTON } from "@/components/landing/LandingPrimitives";

/* The landing page is specified light (white, ink, one red) regardless of the
   app theme, so pin the semantic tokens for this subtree to their light
   values. The app follows the operating system color scheme. The landing
   page does not. */
const LANDING_LIGHT_TOKENS = {
  "--color-primary": "#b3261e",
  "--color-primary-foreground": "#ffffff",
  "--color-accent": "#b3261e",
  "--color-accent-foreground": "#ffffff",
  "--color-surface": "#ffffff",
  "--color-surface-foreground": "#1a1917",
  "--color-surface-2": "#f7f6f3",
  "--color-background": "#ffffff",
  "--color-foreground": "#1a1917",
  "--color-muted": "#6b6862",
  "--color-border": "#1a1917",
  "--color-rule": "#e6e2da",
  "--color-rule-strong": "#c9c4bb",
  "--color-faint": "#8f8b84",
  "--color-wash": "#faf9f6",
  "--color-red-wash": "#fbf1ef",
  "--color-red-soft": "#edcec9",
  colorScheme: "light",
} as CSSProperties;







export default function Home() {

  return (
    <div
      style={LANDING_LIGHT_TOKENS}
      className="min-h-screen bg-[var(--color-background)] font-normal text-[var(--color-foreground)]"
    >
      <LandingMotion>
      <header data-site-header className="sticky top-0 z-40 border-b border-[var(--color-border)] bg-[var(--color-background)] will-change-transform">
        <div className="mx-auto flex h-[68px] w-[min(1240px,calc(100%-64px))] items-center gap-5">
          <Link
            href="/"
            className="inline-flex items-baseline text-xl font-bold tracking-[-0.04em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            aria-label="Teammate home"
          >
            Teammate
            <span className="text-[var(--color-primary)]">.</span>
          </Link>
          <nav
            aria-label="Page"
            className="ml-3 hidden items-center gap-6 md:flex"
          >
            <a
              href="#board"
              className="text-sm font-medium text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            >
              The board
            </a>
            <a
              href="#sync"
              className="text-sm font-medium text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            >
              Sync
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-4">
            <Link
              href="/sign-in"
              className="text-sm font-medium text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            >
              Sign in
            </Link>
            <Link
              href="/sign-in"
              className="inline-flex min-h-[38px] items-center justify-center rounded-sm bg-[var(--color-primary)] px-3.5 text-[13px] font-medium text-[var(--color-primary-foreground)] transition-opacity duration-150 ease-out hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            >
              Start a board
            </Link>
          </div>
        </div>
      </header>

      <main id="main">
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

        <SyncSection />

        <ClockSection />

        <BoardFactsSection />

        <AccessSection />

        <FinaleSection />
      </main>

      <footer className="py-7">
        <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-baseline gap-x-7 gap-y-3 px-5 sm:px-8">
          <Link
            href="/"
            className="text-[15px] font-bold tracking-[-0.04em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            aria-label="Teammate home"
          >
            Teammate<span className="text-[var(--color-primary)]">.</span>
          </Link>
          <p className="text-[11px] text-[var(--color-muted)]">
            A real-time kanban board for product teams who share the work.
          </p>
          <span className="font-mono text-[10px] text-[var(--color-muted)]">
            Postgres / Realtime / RLS
          </span>
          <nav aria-label="Footer" className="flex gap-5 sm:ml-auto">
            <a
              href="#board"
              className="text-[11px] text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            >
              Board
            </a>
            <a
              href="#sync"
              className="text-[11px] text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            >
              Sync
            </a>
            <a
              href="#access"
              className="text-[11px] text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            >
              Access
            </a>
          </nav>
        </div>
      </footer>
      </LandingMotion>
    </div>
  );
}
