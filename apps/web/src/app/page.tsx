"use client";

import Link from "next/link";
import type { CSSProperties } from "react";

import { HeroField } from "@/components/landing/HeroField";
import { LandingMotion } from "@/components/landing/LandingMotion";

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

const PRIMARY_BUTTON =
  "inline-flex min-h-11 items-center justify-center rounded-[4px] bg-[var(--color-primary)] px-5 text-[14px] font-medium tracking-[-0.14px] text-[var(--color-primary-foreground)] transition-opacity duration-150 ease-out hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]";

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

const ROLES = [
  {
    name: "Owner",
    detail:
      "Manage members and workspace settings, write boards, and delete the workspace.",
  },
  {
    name: "Admin",
    detail: "Manage members and workspace settings, and write boards.",
  },
  {
    name: "Member",
    detail: "Create and edit boards, lists, cards, and comments.",
  },
  {
    name: "Viewer",
    detail: "Read the board. No writes, no exceptions in the client.",
  },
] as const;

function CalendarIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-2.5 stroke-current"
      fill="none"
      strokeWidth="1.6"
    >
      <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" />
      <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" />
    </svg>
  );
}

function CommentIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-2.5 stroke-current"
      fill="none"
      strokeWidth="1.6"
    >
      <path d="M3 3.5h10v9H3z" />
      <path d="M5.5 6.5h5M5.5 9h3" />
    </svg>
  );
}

function Avatar({
  initials,
  tone = "ink",
  size = "sm",
}: {
  initials: string;
  tone?: "ink" | "light" | "red";
  size?: "xs" | "sm" | "md";
}) {
  const tones = {
    ink: "bg-[var(--color-foreground)] text-[var(--color-background)]",
    light:
      "bg-[var(--color-surface-2)] text-[var(--color-foreground)] border-[var(--color-border)]/15",
    red: "bg-[var(--color-primary)] text-[var(--color-primary-foreground)]",
  } as const;
  const sizes = {
    xs: "size-[17px] border-[1.5px] text-[6.5px]",
    sm: "size-5 border-[1.5px] text-[7px]",
    md: "size-6 border-2 text-[8px]",
  } as const;

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-full border-[var(--color-background)] font-medium ${sizes[size]} ${tones[tone]}`}
    >
      {initials}
    </span>
  );
}

function BoardPreview() {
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

function SyncWindow({ label }: { label: string }) {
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
            <span className="opacity-[0.3]">Teammate</span><span className="text-[var(--color-primary)]">.</span>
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

        <section id="access" className="border-b border-[var(--color-border)]">
          <div className="mx-auto grid w-full max-w-[1240px] gap-10 px-5 py-14 sm:px-8 sm:py-16 lg:grid-cols-2 lg:gap-14">
            <div>
              <h2 data-motion-heading className="max-w-[17ch] text-[clamp(2.25rem,3.4vw,2.875rem)] leading-[1.02] font-bold tracking-[-0.045em] text-balance">
                Access is a database fact.
              </h2>
              <p className="mt-5 max-w-[45ch] text-[15px] leading-[1.6] text-[var(--color-muted)]">
                Owners, admins, members, and viewers are enforced by row level
                security in Postgres. A removed teammate loses access on the next
                request.
              </p>
              <p className="mt-4 max-w-[45ch] text-[15px] leading-[1.6] text-[var(--color-muted)]">
                <strong className="font-medium text-[var(--color-foreground)]">
                  Hiding a button is not a permission.
                </strong>{" "}
                Every table checks the caller’s role before it returns or changes
                a row.
              </p>
            </div>

            <dl data-reveal className="border-t border-[var(--color-border)]">
              {ROLES.map((role) => (
                <div
                  key={role.name}
                  className="grid grid-cols-[80px_minmax(0,1fr)] items-baseline gap-3 border-b border-[var(--color-border)]/15 py-3"
                >
                  <dt className="text-xs font-bold">{role.name}</dt>
                  <dd className="text-xs leading-[1.5] text-[var(--color-muted)]">
                    {role.detail}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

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
