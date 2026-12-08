"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import { HeroField } from "@/components/landing/HeroField";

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
  colorScheme: "light",
} as CSSProperties;

const PRIMARY_BUTTON =
  "inline-flex min-h-12 items-center justify-center rounded-sm bg-[var(--color-primary)] px-6 text-[15px] font-medium text-[var(--color-primary-foreground)] transition-opacity duration-150 ease-out hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]";

const SYNC_STEPS = [
  {
    time: "00:00",
    title: "The connection drops",
    body: "Keep typing. The board does not wait for the server.",
    progress: "88%",
  },
  {
    time: "00:07",
    title: "The queue grows",
    body: "Twenty edits sit in the local queue, in the order you made them.",
    progress: "76%",
  },
  {
    time: "01:00",
    title: "The connection returns",
    body: "The queue drains with backoff. Echoes are dropped by id.",
    progress: "64%",
  },
  {
    time: "01:00",
    title: "The board is current",
    body: "Twenty edits delivered. No duplicates, no lost work.",
    progress: "100%",
  },
] as const;

const CARD_FACTS = [
  {
    title: "Labels, owners, and dates",
    body: "Free-form labels, one assignee, and a due date live on the row.",
  },
  {
    title: "Comments stay with the card",
    body: "Threads open inside the card, next to the change they explain.",
  },
  {
    title: "Presence has a short memory",
    body: "See who is inside a card while they edit. The mark clears within two minutes after they leave.",
  },
  {
    title: "Activity keeps the receipts",
    body: "The last 50 events, with actor, action, and target.",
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
      className="size-3 stroke-current"
      fill="none"
      strokeWidth="1.5"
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
      className="size-3 stroke-current"
      fill="none"
      strokeWidth="1.5"
    >
      <path d="M3 3.5h10v9H3z" />
      <path d="M5.5 6.5h5M5.5 9h3" />
    </svg>
  );
}

function Avatar({
  initials,
  tone = "ink",
}: {
  initials: string;
  tone?: "ink" | "light" | "red";
}) {
  const tones = {
    ink: "bg-[var(--color-foreground)] text-[var(--color-background)]",
    light:
      "bg-[var(--color-surface-2)] text-[var(--color-foreground)] border-[var(--color-border)]/15",
    red: "bg-[var(--color-primary)] text-[var(--color-primary-foreground)]",
  } as const;

  return (
    <span
      aria-hidden="true"
      className={`inline-flex size-5 items-center justify-center rounded-full border-[1.5px] border-[var(--color-background)] text-[7px] font-medium ${tones[tone]}`}
    >
      {initials}
    </span>
  );
}

function BoardPreview() {
  return (
    <div
      role="img"
      aria-label="Example Teammate board with three lists, labels, assignees, due dates, comments, and a live editing mark on one card."
      className="overflow-hidden rounded border border-[var(--color-border)] bg-[var(--color-background)]"
    >
      <div className="flex min-h-11 items-center gap-2 border-b border-[var(--color-border)] px-3 text-[11px] font-medium">
        <span>Launch</span>
        <span aria-hidden="true" className="text-[var(--color-muted)]">
          /
        </span>
        <span className="text-[var(--color-muted)]">Product</span>
        <div className="ml-auto flex items-center gap-2">
          <span className="flex">
            <Avatar initials="ar" />
            <span className="-ml-1">
              <Avatar initials="km" tone="light" />
            </span>
            <span className="-ml-1">
              <Avatar initials="jd" tone="red" />
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] whitespace-nowrap text-[var(--color-primary)]">
            <span aria-hidden="true" className="size-1 rounded-full bg-current" />
            2 editing
          </span>
        </div>
      </div>

      <div className="grid gap-2.5 bg-[var(--color-surface-2)] p-2.5 min-[680px]:grid-cols-3">
        <section
          aria-label="Now"
          className="min-w-0 rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2"
        >
          <div className="flex items-center justify-between gap-1.5 pb-2">
            <h3 className="text-[11px] font-bold">Now</h3>
            <span className="font-mono text-[9px] text-[var(--color-muted)]">
              2
            </span>
          </div>
          <article className="rounded-sm border border-[var(--color-primary)] bg-[var(--color-background)] p-2 ring-1 ring-[var(--color-primary)]">
            <div className="mb-1.5 flex flex-wrap gap-1">
              <span className="inline-flex h-4 items-center rounded-sm border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/10 px-1.5 text-[9px] leading-none font-medium text-[var(--color-primary)]">
                sync
              </span>
              <span className="inline-flex h-4 items-center rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-surface-2)] px-1.5 text-[9px] leading-none font-medium text-[var(--color-muted)]">
                backend
              </span>
            </div>
            <h4 className="text-[12px] leading-[1.35] font-medium">
              Drain the offline queue on reconnect
            </h4>
            <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-[var(--color-primary)]">
              <span
                aria-hidden="true"
                className="size-1 rounded-full bg-current"
              />
              ar is editing
            </span>
            <div className="mt-2 flex items-center gap-2 text-[10px] text-[var(--color-muted)]">
              <span className="inline-flex items-center gap-1">
                <CalendarIcon />
                Today
              </span>
              <span className="inline-flex items-center gap-1">
                <CommentIcon />4
              </span>
              <span className="ml-auto">
                <Avatar initials="ar" />
              </span>
            </div>
          </article>
          <article className="mt-1.5 rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2">
            <div className="mb-1.5 flex flex-wrap gap-1">
              <span className="inline-flex h-4 items-center rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-surface-2)] px-1.5 text-[9px] leading-none font-medium text-[var(--color-muted)]">
                board
              </span>
            </div>
            <h4 className="text-[12px] leading-[1.35] font-medium">
              Add a WIP limit per list
            </h4>
            <div className="mt-2 flex items-center gap-2 text-[10px] text-[var(--color-muted)]">
              <span>Sep 18</span>
              <span className="ml-auto">
                <Avatar initials="km" tone="light" />
              </span>
            </div>
          </article>
        </section>

        <section
          aria-label="Next"
          className="min-w-0 rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2"
        >
          <div className="flex items-center justify-between gap-1.5 pb-2">
            <h3 className="text-[11px] font-bold">Next</h3>
            <span className="font-mono text-[9px] text-[var(--color-muted)]">
              2
            </span>
          </div>
          <article className="rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2">
            <div className="mb-1.5 flex flex-wrap gap-1">
              <span className="inline-flex h-4 items-center rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-surface-2)] px-1.5 text-[9px] leading-none font-medium text-[var(--color-muted)]">
                presence
              </span>
            </div>
            <h4 className="text-[12px] leading-[1.35] font-medium">
              Presence clears after exit
            </h4>
            <div className="mt-2 flex items-center gap-2 text-[10px] text-[var(--color-muted)]">
              <span>2 comments</span>
              <span className="ml-auto">
                <Avatar initials="jd" tone="red" />
              </span>
            </div>
          </article>
          <article className="mt-1.5 rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2">
            <div className="mb-1.5 flex flex-wrap gap-1">
              <span className="inline-flex h-4 items-center rounded-sm border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/10 px-1.5 text-[9px] leading-none font-medium text-[var(--color-primary)]">
                sync
              </span>
            </div>
            <h4 className="text-[12px] leading-[1.35] font-medium">
              Show the saving badge during a write
            </h4>
            <div className="mt-2 flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-sm border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/10 px-1.5 py-0.5 text-[9px] font-medium text-[var(--color-primary)]">
                <span
                  aria-hidden="true"
                  className="size-1 rounded-full bg-current"
                />
                Saving 1
              </span>
              <span className="ml-auto">
                <Avatar initials="ar" />
              </span>
            </div>
          </article>
        </section>

        <section
          aria-label="Done"
          className="min-w-0 rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2"
        >
          <div className="flex items-center justify-between gap-1.5 pb-2">
            <h3 className="text-[11px] font-bold">Done</h3>
            <span className="font-mono text-[9px] text-[var(--color-muted)]">
              2
            </span>
          </div>
          <article className="rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2">
            <h4 className="text-[12px] leading-[1.35] font-medium text-[var(--color-muted)]">
              Write the reconnect test
            </h4>
            <div className="mt-2 flex items-center gap-2 text-[10px] text-[var(--color-muted)]">
              <span>Done</span>
              <span className="ml-auto">
                <Avatar initials="km" tone="light" />
              </span>
            </div>
          </article>
          <article className="mt-1.5 rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2">
            <h4 className="text-[12px] leading-[1.35] font-medium text-[var(--color-muted)]">
              Keyboard shortcut for quick add
            </h4>
            <div className="mt-2 flex items-center gap-2 text-[10px] text-[var(--color-muted)]">
              <span>Done</span>
              <span className="ml-auto">
                <Avatar initials="ar" />
              </span>
            </div>
          </article>
        </section>
      </div>

      <div className="flex min-h-8 items-center gap-3 border-t border-[var(--color-border)]/15 px-3 font-mono text-[9px] text-[var(--color-muted)]">
        <span className="inline-flex items-center gap-1 text-[var(--color-muted)]">
          <span aria-hidden="true" className="size-1 rounded-full bg-current" />
          Synced
        </span>
        <span>2 online</span>
        <span className="ml-auto">last write just now</span>
      </div>
    </div>
  );
}

function DemoWindow({
  label,
  moved,
  saving,
}: {
  label: string;
  moved: boolean;
  saving: boolean;
}) {
  return (
    <article
      aria-label={`${label} demo`}
      className="overflow-hidden rounded border border-[var(--color-border)]/20 bg-[var(--color-background)]"
    >
      <div className="flex min-h-11 items-center gap-3 border-b border-[var(--color-border)]/15 px-3">
        <span className="text-[13px] font-medium">{label}</span>
        <span className="text-[11px] text-[var(--color-muted)]">Launch</span>
        <span
          className={`ml-auto inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 text-[11px] leading-none font-medium ${
            saving
              ? "border-[var(--color-primary)]/30 bg-[var(--color-primary)]/10 text-[var(--color-primary)]"
              : "border-[var(--color-border)]/15 bg-[var(--color-surface-2)] text-[var(--color-muted)]"
          }`}
        >
          <span aria-hidden="true" className="size-1 rounded-full bg-current" />
          {saving ? "Saving 1" : "Synced"}
        </span>
      </div>

      <div className="grid min-h-60 grid-cols-[1.28fr_0.72fr] content-start gap-3 bg-[var(--color-surface-2)] p-3.5">
        <section
          aria-label={`In progress in ${label}`}
          className="min-w-0 rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2.5"
        >
          <div className="flex items-center justify-between gap-1.5 pb-2">
            <span className="text-[11px] font-bold">In progress</span>
            <span className="font-mono text-[9px] text-[var(--color-muted)]">
              {moved ? "2" : "3"}
            </span>
          </div>
          <article className="rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2">
            <div className="mb-1.5 flex flex-wrap gap-1">
              <span className="inline-flex h-4 items-center rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-surface-2)] px-1.5 text-[9px] leading-none font-medium text-[var(--color-muted)]">
                board
              </span>
            </div>
            <h3 className="text-[12px] leading-[1.35] font-medium">
              Add a WIP limit per list
            </h3>
          </article>
          <article className="mt-1.5 rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2">
            <div className="mb-1.5 flex flex-wrap gap-1">
              <span className="inline-flex h-4 items-center rounded-sm border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/10 px-1.5 text-[9px] leading-none font-medium text-[var(--color-primary)]">
                sync
              </span>
            </div>
            <h3 className="text-[12px] leading-[1.35] font-medium">
              Show the saving badge during a write
            </h3>
          </article>
          {!moved ? (
            <article className="mt-1.5 rounded-sm border border-[var(--color-primary)] bg-[var(--color-background)] p-2">
              <div className="mb-1.5 flex flex-wrap gap-1">
                <span className="inline-flex h-4 items-center rounded-sm border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/10 px-1.5 text-[9px] leading-none font-medium text-[var(--color-primary)]">
                  sync
                </span>
              </div>
              <h3 className="text-[12px] leading-[1.35] font-medium">
                Drain the offline queue
              </h3>
              <p className="mt-1 text-[10px] text-[var(--color-primary)]">
                ar is editing
              </p>
            </article>
          ) : null}
        </section>

        <section
          aria-label={`Done in ${label}`}
          className="min-w-0 rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2.5"
        >
          <div className="flex items-center justify-between gap-1.5 pb-2">
            <span className="text-[11px] font-bold">Done</span>
            <span className="font-mono text-[9px] text-[var(--color-muted)]">
              {moved ? "3" : "2"}
            </span>
          </div>
          <article className="rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2">
            <h3 className="text-[12px] leading-[1.35] font-medium">
              Write the reconnect test
            </h3>
          </article>
          <article className="mt-1.5 rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2">
            <h3 className="text-[12px] leading-[1.35] font-medium">
              Keyboard shortcut for quick add
            </h3>
          </article>
          {moved ? (
            <article className="mt-1.5 rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-background)] p-2">
              <div className="mb-1.5 flex flex-wrap gap-1">
                <span className="inline-flex h-4 items-center rounded-sm border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/10 px-1.5 text-[9px] leading-none font-medium text-[var(--color-primary)]">
                  sync
                </span>
              </div>
              <h3 className="text-[12px] leading-[1.35] font-medium">
                Drain the offline queue
              </h3>
              <p className="mt-1 text-[10px] text-[var(--color-muted)]">
                ar is editing
              </p>
            </article>
          ) : null}
        </section>
      </div>
    </article>
  );
}

export default function Home() {
  const [moved, setMoved] = useState(false);
  const [saving, setSaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function moveCard() {
    if (saving) return;

    setMoved((value) => !value);
    setSaving(true);

    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaving(false), 700);
  }

  return (
    <div
      style={LANDING_LIGHT_TOKENS}
      className="min-h-screen bg-[var(--color-background)] font-normal text-[var(--color-foreground)]"
    >
      <header className="sticky top-0 z-40 border-b border-[var(--color-border)] bg-[var(--color-background)]">
        <div className="mx-auto flex h-[68px] w-full max-w-[1240px] items-center gap-5 px-5 sm:px-8">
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
        <section className="relative isolate overflow-hidden border-b border-[var(--color-border)]">
          <HeroField />
          <div className="relative mx-auto grid w-full max-w-[1240px] gap-12 px-5 pt-12 pb-12 sm:px-8 sm:pt-16 sm:pb-16 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:items-start lg:gap-14">
            <div>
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
        </section>

        <section
          id="sync"
          className="border-b border-[var(--color-border)] bg-[var(--color-surface-2)]"
        >
          <div className="mx-auto w-full max-w-[1240px] px-5 py-14 sm:px-8 sm:py-16">
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-14">
              <h2 className="max-w-[17ch] text-[clamp(2.25rem,3.4vw,2.875rem)] leading-[1.02] font-bold tracking-[-0.045em] text-balance">
                Two windows. One move.
              </h2>
              <p className="max-w-[46ch] text-[15.5px] leading-[1.6] text-[var(--color-muted)]">
                Press the button. The card moves in both windows, and the badge
                reports the write.
              </p>
            </div>

            <div className="mt-8 grid gap-3 lg:grid-cols-2">
              <DemoWindow label="Your window" moved={moved} saving={saving} />
              <DemoWindow label="Their window" moved={moved} saving={saving} />
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={moveCard}
                disabled={saving}
                className={`${PRIMARY_BUTTON} disabled:cursor-not-allowed disabled:opacity-55`}
              >
                {moved ? "Move it back" : "Move the card"}
              </button>
              <span className="text-[13px] text-[var(--color-muted)]">
                {moved
                  ? "The card moves back to In progress in both windows."
                  : "The card moves to Done in both windows."}
              </span>
            </div>
            <p className="sr-only" role="status" aria-live="polite">
              {saving
                ? moved
                  ? "Saving 1. The card moved to Done in both windows."
                  : "Saving 1. The card moved back to In progress in both windows."
                : moved
                  ? "Synced. The card is in Done in both windows."
                  : "Synced. The card is in In progress in both windows."}
            </p>
            <p className="mt-3 text-xs text-[var(--color-muted)]">
              A simulation of the sync loop, not a live connection.
            </p>
          </div>
        </section>

        <section className="border-b border-[var(--color-border)]">
          <div className="mx-auto w-full max-w-[1240px] px-5 py-14 sm:px-8 sm:py-16">
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-14">
              <h2 className="max-w-[17ch] text-[clamp(2.25rem,3.4vw,2.875rem)] leading-[1.02] font-bold tracking-[-0.045em] text-balance">
                The queue holds what the network drops.
              </h2>
              <p className="max-w-[46ch] text-[15.5px] leading-[1.6] text-[var(--color-muted)]">
                Edits queue in the browser while the connection is gone. When it
                returns, the queue drains in order and the server sees each edit
                once. A 60 second outage with 20 queued edits ends the same way:
                nothing lost, nothing duplicated.
              </p>
            </div>

            <div
              role="img"
              aria-label="Timeline. At zero seconds the connection drops while you keep editing. At seven seconds twenty edits sit in the local queue. At one minute the connection returns. The queue drains and each edit is delivered once."
              className="mt-10 grid grid-cols-2 border-t border-[var(--color-border)] lg:grid-cols-4"
            >
              {SYNC_STEPS.map((step) => (
                <div
                  key={step.time + step.title}
                  className="border-[var(--color-border)]/15 py-4 pr-4 not-last:border-b not-last:border-r lg:border-r lg:border-b-0 lg:px-5 lg:first:pl-0"
                >
                  <span className="font-mono text-[10px] tracking-normal text-[var(--color-primary)]">
                    {step.time}
                  </span>
                  <h3 className="mt-2 text-sm font-bold">{step.title}</h3>
                  <p className="mt-1.5 max-w-[32ch] text-sm leading-[1.5] text-[var(--color-muted)]">
                    {step.body}
                  </p>
                  <span
                    aria-hidden="true"
                    className="mt-5 block h-0.5 bg-[var(--color-border)]/15"
                  >
                    <span
                      className="block h-0.5 bg-[var(--color-foreground)]"
                      style={{ width: step.progress }}
                    />
                  </span>
                </div>
              ))}
            </div>

            <p className="mt-4 text-xs text-[var(--color-muted)]">
              What you see is the queue’s report. Saving, offline, and conflict
              are states the badge names, not guesses the UI makes.
            </p>
          </div>
        </section>

        <section id="board" className="border-b border-[var(--color-border)]">
          <div className="mx-auto w-full max-w-[1240px] px-5 py-14 sm:px-8 sm:py-16">
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-14">
              <h2 className="max-w-[17ch] text-[clamp(2.25rem,3.4vw,2.875rem)] leading-[1.02] font-bold tracking-[-0.045em] text-balance">
                A card is a small, complete record.
              </h2>
              <p className="max-w-[46ch] text-[15.5px] leading-[1.6] text-[var(--color-muted)]">
                The title is the least of it. Every card carries the label, the
                owner, the date, the conversation, and the person inside it.
              </p>
            </div>

            <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14">
              <div className="rounded-md border border-[var(--color-border)] bg-[var(--color-background)] p-4">
                <div className="mb-3 flex flex-wrap gap-1">
                  <span className="inline-flex h-4 items-center rounded-sm border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/10 px-1.5 text-[9px] leading-none font-medium text-[var(--color-primary)]">
                    sync
                  </span>
                  <span className="inline-flex h-4 items-center rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-surface-2)] px-1.5 text-[9px] leading-none font-medium text-[var(--color-muted)]">
                    backend
                  </span>
                  <span className="inline-flex h-4 items-center rounded-sm border border-[var(--color-border)]/15 bg-[var(--color-surface-2)] px-1.5 text-[9px] leading-none font-medium text-[var(--color-muted)]">
                    priority
                  </span>
                </div>
                <h3 className="text-xl leading-[1.25] font-bold tracking-[-0.025em]">
                  Drain the offline queue on reconnect
                </h3>
                <p className="mt-2 max-w-[42ch] text-[13px] leading-[1.5] text-[var(--color-muted)]">
                  Replay queued mutations in order, drop the echoes, and keep the
                  badge truthful while the request is in flight.
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-[10px] text-[var(--color-primary)]">
                  <span
                    aria-hidden="true"
                    className="size-1 rounded-full bg-current"
                  />
                  ar is editing
                </span>
                <div className="mt-4 flex items-center gap-3 border-t border-[var(--color-border)]/15 pt-3 text-[10px] text-[var(--color-muted)]">
                  <Avatar initials="ar" tone="red" />
                  <span>Assignee</span>
                  <span className="inline-flex items-center gap-1">
                    <CalendarIcon />
                    Due today
                  </span>
                  <span className="ml-auto">4 comments</span>
                </div>
              </div>

              <div className="border-t border-[var(--color-border)]">
                {CARD_FACTS.map((fact) => (
                  <article
                    key={fact.title}
                    className="border-b border-[var(--color-border)]/15 py-4"
                  >
                    <h3 className="text-sm font-bold">{fact.title}</h3>
                    <p className="mt-1 max-w-[52ch] text-sm leading-[1.5] text-[var(--color-muted)]">
                      {fact.body}
                    </p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="access" className="border-b border-[var(--color-border)]">
          <div className="mx-auto grid w-full max-w-[1240px] gap-10 px-5 py-14 sm:px-8 sm:py-16 lg:grid-cols-2 lg:gap-14">
            <div>
              <h2 className="max-w-[17ch] text-[clamp(2.25rem,3.4vw,2.875rem)] leading-[1.02] font-bold tracking-[-0.045em] text-balance">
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

            <dl className="border-t border-[var(--color-border)]">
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

        <section className="border-b border-[var(--color-border)]">
          <div className="mx-auto w-full max-w-[1240px] px-5 py-16 sm:px-8 sm:py-20">
            <h2 className="max-w-[14ch] text-[clamp(2.5rem,4.8vw,4rem)] leading-[0.98] font-bold tracking-[-0.05em] text-balance">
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
    </div>
  );
}
