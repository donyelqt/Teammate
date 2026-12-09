"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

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
          <article className="rounded border border-[var(--color-primary)] bg-[var(--color-background)] p-[9px] shadow-[0_0_0_1px_var(--color-primary),0_1px_1px_rgba(23,22,20,0.03)]">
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
            <div className="mt-2 flex items-center gap-2 text-[9.5px] text-[var(--color-faint)]">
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
      className="overflow-hidden rounded-md border border-[var(--color-rule-strong)] bg-[var(--color-background)]"
    >
      <div className="flex h-[42px] items-center gap-2.5 border-b border-[var(--color-rule)] px-3.5">
        <span className="text-[12.5px] font-medium">{label}</span>
        <span className="text-[11px] text-[var(--color-faint)]">Launch</span>
        <span
          className={`ml-auto inline-flex items-center gap-[5px] rounded-[3px] border px-[7px] py-1 text-[10.5px] leading-none font-medium ${
            saving
              ? "border-[var(--color-red-soft)] bg-[var(--color-red-wash)] text-[var(--color-primary)]"
              : "border-[var(--color-rule)] bg-[var(--color-wash)] text-[var(--color-muted)]"
          }`}
        >
          <span aria-hidden="true" className="size-[5px] rounded-full bg-current" />
          {saving ? "Saving 1" : "Synced"}
        </span>
      </div>

      <div className="grid content-start grid-cols-[1.28fr_0.72fr] gap-3 bg-[var(--color-wash)] p-3.5">
        <section aria-label={`In progress in ${label}`} className="min-w-0">
          <div className="flex items-center justify-between gap-1.5 px-0.5 pb-2">
            <span className="text-[11px] font-bold">In progress</span>
            <span className="font-mono text-[9px] font-normal text-[var(--color-faint)]">
              {moved ? "2" : "3"}
            </span>
          </div>
          <article className="rounded border border-[var(--color-rule)] bg-[var(--color-background)] p-[9px]">
            <div className="mb-1.5 flex flex-wrap gap-1">
              <span className="inline-flex h-4 items-center rounded-[2px] border border-[var(--color-rule)] bg-[var(--color-wash)] px-1.5 text-[9.5px] leading-none font-medium text-[var(--color-muted)]">
                board
              </span>
            </div>
            <h3 className="text-[12px] leading-[1.35] font-medium">
              Add a WIP limit per list
            </h3>
          </article>
          <article className="mt-[7px] rounded border border-[var(--color-rule)] bg-[var(--color-background)] p-[9px]">
            <div className="mb-1.5 flex flex-wrap gap-1">
              <span className="inline-flex h-4 items-center rounded-[2px] border border-[var(--color-red-soft)] bg-[var(--color-red-wash)] px-1.5 text-[9.5px] leading-none font-medium text-[var(--color-primary)]">
                sync
              </span>
            </div>
            <h3 className="text-[12px] leading-[1.35] font-medium">
              Show the saving badge during a write
            </h3>
          </article>
          {!moved ? (
            <article className="mt-[7px] rounded border border-[var(--color-primary)] bg-[var(--color-background)] p-[9px]">
              <div className="mb-1.5 flex flex-wrap gap-1">
                <span className="inline-flex h-4 items-center rounded-[2px] border border-[var(--color-red-soft)] bg-[var(--color-red-wash)] px-1.5 text-[9.5px] leading-none font-medium text-[var(--color-primary)]">
                  sync
                </span>
              </div>
              <h3 className="text-[12px] leading-[1.35] font-medium">
                Drain the offline queue
              </h3>
              <p className="mt-1.5 text-[9.5px] leading-[1.4] text-[var(--color-faint)]">
                ar is editing
              </p>
            </article>
          ) : null}
        </section>

        <section aria-label={`Done in ${label}`} className="min-w-0">
          <div className="flex items-center justify-between gap-1.5 px-0.5 pb-2">
            <span className="text-[11px] font-bold">Done</span>
            <span className="font-mono text-[9px] font-normal text-[var(--color-faint)]">
              {moved ? "3" : "2"}
            </span>
          </div>
          <article className="rounded border border-[var(--color-rule)] bg-[var(--color-background)] p-[9px]">
            <h3 className="text-[12px] leading-[1.35] font-medium">
              Write the reconnect test
            </h3>
          </article>
          <article className="mt-[7px] rounded border border-[var(--color-rule)] bg-[var(--color-background)] p-[9px]">
            <h3 className="text-[12px] leading-[1.35] font-medium">
              Keyboard shortcut for quick add
            </h3>
          </article>
          {moved ? (
            <article className="mt-[7px] rounded border border-[var(--color-primary)] bg-[var(--color-background)] p-[9px]">
              <div className="mb-1.5 flex flex-wrap gap-1">
                <span className="inline-flex h-4 items-center rounded-[2px] border border-[var(--color-red-soft)] bg-[var(--color-red-wash)] px-1.5 text-[9.5px] leading-none font-medium text-[var(--color-primary)]">
                  sync
                </span>
              </div>
              <h3 className="text-[12px] leading-[1.35] font-medium">
                Drain the offline queue
              </h3>
              <p className="mt-1.5 text-[9.5px] leading-[1.4] text-[var(--color-faint)]">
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
  const timer = useRef<NodeJS.Timeout | undefined>(undefined);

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

  const handleSyncMove = useCallback((movedNext: boolean) => {
    setMoved(movedNext);
    setSaving(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaving(false), 700);
  }, []);

  return (
    <div
      style={LANDING_LIGHT_TOKENS}
      className="min-h-screen bg-[var(--color-background)] font-normal text-[var(--color-foreground)]"
    >
      <LandingMotion onSyncMove={handleSyncMove}>
      <header className="sticky top-0 z-40 border-b border-[var(--color-border)] bg-[var(--color-background)]">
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
        <section className="relative isolate overflow-hidden border-b border-[var(--color-border)]">
          <HeroField />
          <div className="relative mx-auto grid w-[min(1240px,calc(100%-64px))] gap-12 pt-12 pb-12 sm:pt-16 sm:pb-16 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:items-start lg:gap-14">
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
          data-sync-pin
          className="border-b border-[var(--color-foreground)] bg-[var(--color-wash)]"
        >
          <div className="mx-auto w-[min(1240px,calc(100%-64px))] py-[88px]">
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-16">
              <h2 data-motion-heading className="max-w-[16ch] text-[clamp(34px,3.4vw,48px)] leading-[1.02] font-bold tracking-[-0.04em] text-balance">
                Two windows. One move.
              </h2>
              <p className="max-w-[50ch] text-[17px] leading-[1.55] tracking-[-0.012em] text-[var(--color-muted)]">
                Press the button. The card moves in both windows, and the badge
                reports the write.
              </p>
            </div>
            <div aria-hidden="true" className="relative mt-8 h-14 max-w-[50ch]">
              <p data-sync-caption className="absolute inset-0 text-[15px] font-medium text-[var(--color-foreground)]">
                Scroll on. The card leaves In progress.
              </p>
              <p data-sync-caption className="absolute inset-0 text-[15px] font-medium text-[var(--color-foreground)] motion-reduce:hidden">
                Saving. The badge reports the write in both windows.
              </p>
              <p data-sync-caption className="absolute inset-0 text-[15px] font-medium text-[var(--color-foreground)] motion-reduce:hidden">
                Done in both windows. Scroll back to rewind.
              </p>
            </div>
            <noscript>
              <style>{`[data-sync-caption]{position:static !important;opacity:1 !important;height:auto !important}`}</style>
            </noscript>

            <div data-reveal className="mt-10 grid gap-5 lg:grid-cols-2">
              <DemoWindow label="Your window" moved={moved} saving={saving} />
              <DemoWindow label="Their window" moved={moved} saving={saving} />
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={moveCard}
                disabled={saving}
                className={`${PRIMARY_BUTTON} disabled:cursor-not-allowed disabled:opacity-55`}
              >
                {moved ? "Move it back" : "Move the card"}
              </button>
<span className="text-[13px] text-[var(--color-faint)]">
                {moved
                  ? "The card is in Done in both windows."
                  : "The card is back in progress in both windows."}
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
            <p className="mt-[18px] flex items-center gap-2.5 text-[12px] text-[var(--color-faint)]">
              <span
                aria-hidden="true"
                className="inline-block h-px w-[18px] bg-[var(--color-rule-strong)]"
              />
              A simulation of the sync loop, not a live connection.
            </p>
          </div>
        </section>

        <section data-clock-pin className="border-b border-[var(--color-foreground)]">
          <div className="mx-auto w-[min(1240px,calc(100%-64px))] py-[88px]">
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-16">
              <h2 data-motion-heading className="max-w-[16ch] text-[clamp(34px,3.4vw,48px)] leading-[1.02] font-bold tracking-[-0.04em] text-balance">
                The queue holds what the network drops.
              </h2>
              <p className="max-w-[50ch] text-[17px] leading-[1.55] tracking-[-0.012em] text-[var(--color-muted)]">
                Edits queue in the browser while the connection is gone. When it
                returns, the queue drains in order and the server sees each edit
                once. A 60 second outage with 20 queued edits ends the same way:
                nothing lost, nothing duplicated.
              </p>
            </div>
            <div aria-hidden="true" className="mt-12 flex items-baseline justify-between border-t border-[var(--color-foreground)] pt-4">
              <span className="text-[11px] font-bold tracking-[0.18em] text-[var(--color-faint)]">
                ELAPSED
              </span>
              <span data-clock-label className="font-mono text-[28px] leading-none text-[var(--color-foreground)] tabular-nums">
                00:00
              </span>
            </div>

            <div
              role="img"
              aria-label="Timeline. At zero seconds the connection drops while you keep editing. At seven seconds twenty edits sit in the local queue. At one minute the connection returns. The queue drains and each edit is delivered once."
              className="mt-14 grid grid-cols-2 border-t border-[var(--color-foreground)] lg:grid-cols-4"
            >
              {SYNC_STEPS.map((step) => (
                <div
                  key={step.time + step.title}
                  data-clock-step
                  className="py-[22px] pr-6 not-last:border-b not-last:border-r not-last:border-[var(--color-rule)] lg:border-r lg:border-[var(--color-rule)] lg:border-b-0"
                >
                  <span data-clock-time className="block font-mono text-[12px] tracking-normal text-[var(--color-primary)] [font-variant-numeric:tabular-nums]">
                    {step.time}
                  </span>
                  <h3 className="mt-[30px] text-base font-bold tracking-[-0.02em]">
                    {step.title}
                  </h3>
                  <p className="mt-2 max-w-[26ch] text-sm leading-[1.5] text-[var(--color-muted)]">
                    {step.body}
                  </p>
                  <span
                    aria-hidden="true"
                    className="mt-[22px] block h-[3px] bg-[var(--color-rule)]"
                  >
                    <span
                      data-clock-bar
                      className={`block h-[3px] w-full origin-left ${step.accent ? "bg-[var(--color-primary)]" : "bg-[var(--color-foreground)]"}`}
                      style={{
                        transform: `scaleX(${Number(step.width.replace("%", "")) / 100})`,
                      }}
                    />
                  </span>
                </div>
              ))}
            </div>

            <p className="mt-10 flex items-baseline gap-2.5 text-sm text-[var(--color-muted)]">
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
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-16">
              <h2 data-motion-heading className="max-w-[16ch] text-[clamp(34px,3.4vw,48px)] leading-[1.02] font-bold tracking-[-0.04em] text-balance">
                A card is a small, complete record.
              </h2>
              <p className="max-w-[50ch] text-[17px] leading-[1.55] tracking-[-0.012em] text-[var(--color-muted)]">
                The title is the least of it. Every card carries the label, the
                owner, the date, the conversation, and the person inside it.
              </p>
            </div>

            <div className="mt-14 grid items-start gap-[72px] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <div className="rounded-[6px] border border-[var(--color-foreground)] bg-[var(--color-background)] p-5 shadow-[10px_10px_0_0_var(--color-wash),10px_10px_0_1px_var(--color-rule)]">
                <div className="mb-2.5 flex flex-wrap gap-1">
                  <span className="inline-flex h-5 items-center rounded-[3px] border border-[var(--color-red-soft)] bg-[var(--color-red-wash)] px-[7px] text-[10px] leading-none font-medium text-[var(--color-primary)]">
                    sync
                  </span>
                  <span className="inline-flex h-5 items-center rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-wash)] px-[7px] text-[10px] leading-none font-medium text-[var(--color-muted)]">
                    backend
                  </span>
                  <span className="inline-flex h-5 items-center rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-wash)] px-[7px] text-[10px] leading-none font-medium text-[var(--color-muted)]">
                    priority
                  </span>
                </div>
                <h3 className="max-w-[20ch] text-[22px] leading-[1.2] font-bold tracking-[-0.03em]">
                  Drain the offline queue on reconnect
                </h3>
                <p className="mt-2.5 max-w-[40ch] text-sm leading-[1.5] text-[var(--color-muted)]">
                  Replay queued mutations in order, drop the echoes, and keep the
                  badge truthful while the request is in flight.
                </p>
                <span className="mt-3.5 inline-flex items-center gap-1.5 rounded-[3px] border border-[var(--color-red-soft)] bg-[var(--color-red-wash)] px-2 py-[5px] text-[10.5px] text-[var(--color-primary)]">
                  <span
                    aria-hidden="true"
                    className="size-[5px] rounded-full bg-current"
                  />
                  ar is editing
                </span>
                <div className="mt-[22px] flex items-center gap-3 border-t border-[var(--color-rule)] pt-3.5 text-[12px] text-[var(--color-muted)]">
                  <Avatar initials="ar" tone="red" size="md" />
                  <span>Assignee</span>
                  <span className="inline-flex items-center gap-1">
                    <CalendarIcon />
                    Due today
                  </span>
                  <span className="ml-auto">4 comments</span>
                </div>
              </div>

              <div className="border-t border-[var(--color-rule)]">
                {CARD_FACTS.map((fact) => (
                  <article
                    key={fact.title}
                    data-board-panel
                    className="sticky top-24 min-h-[170px] border-b border-[var(--color-rule)] bg-[var(--color-background)] py-[22px] motion-reduce:static"
                  >
                    <h3 className="text-[19px] font-bold tracking-[-0.025em]">
                      {fact.title}
                    </h3>
                    <p className="mt-1.5 max-w-[48ch] text-[15px] leading-[1.55] text-[var(--color-muted)]">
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

        <section className="border-b border-[var(--color-border)]">
          <div data-reveal className="mx-auto w-full max-w-[1240px] px-5 py-16 sm:px-8 sm:py-20">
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
