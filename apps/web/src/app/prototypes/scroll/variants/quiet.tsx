"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

/* Variant C — Quiet cinematic. Native scroll, no Lenis, no pinning.
   GSAP reveals fire once; the page is fully visible with no JS. */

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

const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]";

const QUEUE_STEPS = [
  {
    time: "0s",
    title: "Connection drops",
    body: "You keep editing. Nothing blocks.",
    width: "22%",
    accent: false,
  },
  {
    time: "7s",
    title: "20 edits queued",
    body: "Every edit waits in the browser, in order.",
    width: "58%",
    accent: true,
  },
  {
    time: "60s",
    title: "Connection returns",
    body: "The queue starts to drain.",
    width: "82%",
    accent: true,
  },
  {
    time: "60s+",
    title: "Delivered once",
    body: "Each edit lands once. Nothing lost.",
    width: "100%",
    accent: false,
  },
] as const;

const CARD_FACTS = [
  {
    title: "Labels, owner, date",
    body: "Free-form labels, one assignee, and a due date live on the row. Drag the card and the record moves with it.",
  },
  {
    title: "Comments and presence",
    body: "Threads open inside the card, and you can see who is editing while they edit. The reason for a change sits next to the change.",
  },
  {
    title: "A title that stays put",
    body: "The title is the least of it, and it never drifts. Every card carries the label, the owner, the date, and the conversation.",
  },
] as const;

const ROLES = [
  { name: "OWNER", detail: "Full control, billing, member invites." },
  { name: "ADMIN", detail: "Board settings and roles." },
  { name: "MEMBER", detail: "Edit cards and comment." },
  { name: "VIEWER", detail: "Read only." },
] as const;

/* Manual masked line: mask clips, inner span is what GSAP moves. */
function MaskedLine({ text }: { text: string }) {
  return (
    <span className="block overflow-hidden pb-[0.08em] -mb-[0.08em]">
      <span data-quiet-line className="block will-change-transform">
        {text}
      </span>
    </span>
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

function MiniCard({
  title,
  tag,
  tagAccent = false,
  meta,
  highlighted = false,
}: {
  title: string;
  tag?: string;
  tagAccent?: boolean;
  meta?: string;
  highlighted?: boolean;
}) {
  return (
    <article
      className={`rounded border bg-[var(--color-background)] p-[9px] shadow-[0_1px_1px_rgba(23,22,20,0.03)] ${
        highlighted
          ? "border-[var(--color-primary)] shadow-[0_0_0_1px_var(--color-primary),0_1px_1px_rgba(23,22,20,0.03)]"
          : "border-[var(--color-rule)]"
      }`}
    >
      {tag ? (
        <span
          className={`mb-1.5 inline-flex h-4 items-center rounded-[2px] border px-1.5 text-[9.5px] leading-none font-medium ${
            tagAccent
              ? "border-[var(--color-red-soft)] bg-[var(--color-red-wash)] text-[var(--color-primary)]"
              : "border-[var(--color-rule)] bg-[var(--color-wash)] text-[var(--color-muted)]"
          }`}
        >
          {tag}
        </span>
      ) : null}
      <h4 className="text-[12px] leading-[1.35] font-medium tracking-[-0.008em]">
        {title}
      </h4>
      {meta ? (
        <p className="mt-1.5 text-[9.5px] leading-[1.4] text-[var(--color-faint)]">
          {meta}
        </p>
      ) : null}
    </article>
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
          <div className="grid gap-[7px]">
            <MiniCard
              highlighted
              tag="sync"
              tagAccent
              title="Drain the offline queue on reconnect"
              meta="ar is editing · Today · 4 comments"
            />
            <MiniCard tag="board" title="Add a WIP limit per list" meta="Sep 18" />
          </div>
        </section>

        <section aria-label="Next" className="min-w-0">
          <div className="flex items-center justify-between gap-1.5 px-0.5 pb-2">
            <h3 className="text-[11.5px] font-bold tracking-[-0.005em]">Next</h3>
            <span className="font-mono text-[9px] font-normal text-[var(--color-faint)]">
              2
            </span>
          </div>
          <div className="grid gap-[7px]">
            <MiniCard
              tag="presence"
              title="Presence clears two minutes after exit"
              meta="2 comments"
            />
            <MiniCard
              tag="sync"
              tagAccent
              title="Show the saving badge during a write"
              meta="Saving 1"
            />
          </div>
        </section>

        <section aria-label="Done" className="min-w-0">
          <div className="flex items-center justify-between gap-1.5 px-0.5 pb-2">
            <h3 className="text-[11.5px] font-bold tracking-[-0.005em]">Done</h3>
            <span className="font-mono text-[9px] font-normal text-[var(--color-faint)]">
              2
            </span>
          </div>
          <div className="grid gap-[7px]">
            <MiniCard title="Write the reconnect test" meta="Done" />
            <MiniCard title="Keyboard shortcut for quick add" meta="Done" />
          </div>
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
          className={`ml-auto inline-flex items-center gap-[5px] rounded-[3px] border px-[7px] py-1 text-[10.5px] leading-none font-medium transition-colors duration-150 ease-out ${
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
          <div className="grid gap-[7px]">
            <MiniCard tag="board" title="Add a WIP limit per list" />
            <MiniCard tag="sync" tagAccent title="Show the saving badge during a write" />
            {!moved ? (
              <MiniCard
                highlighted
                tag="sync"
                tagAccent
                title="Drain the offline queue"
                meta="ar is editing"
              />
            ) : null}
          </div>
        </section>

        <section aria-label={`Done in ${label}`} className="min-w-0">
          <div className="flex items-center justify-between gap-1.5 px-0.5 pb-2">
            <span className="text-[11px] font-bold">Done</span>
            <span className="font-mono text-[9px] font-normal text-[var(--color-faint)]">
              {moved ? "3" : "2"}
            </span>
          </div>
          <div className="grid gap-[7px]">
            <MiniCard title="Write the reconnect test" />
            <MiniCard title="Keyboard shortcut for quick add" />
            {moved ? (
              <MiniCard
                highlighted
                tag="sync"
                tagAccent
                title="Drain the offline queue"
                meta="ar is editing"
              />
            ) : null}
          </div>
        </section>
      </div>
    </article>
  );
}

export function QuietScrollPrototype() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState(false);
  const [saving, setSaving] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    gsap.registerPlugin(ScrollTrigger);

    const ctx = gsap.context(() => {
      const heroLines = root.querySelectorAll<HTMLElement>("[data-hero-line]");
      const heroFades = root.querySelectorAll<HTMLElement>("[data-hero-fade]");
      const parallaxLayer = root.querySelector<HTMLElement>("[data-hero-parallax]");
      const headings = root.querySelectorAll<HTMLElement>("[data-quiet-heading]");
      const groups = root.querySelectorAll<HTMLElement>("[data-quiet-group]");
      const singles = root.querySelectorAll<HTMLElement>("[data-quiet-fade]");
      const bars = root.querySelectorAll<HTMLElement>("[data-quiet-bar]");
      const barsWrap = root.querySelector<HTMLElement>("[data-quiet-bars]");

      /* Hero: masked lines rise on load, then copy and preview settle in. */
      if (heroLines.length > 0) {
        gsap.fromTo(
          heroLines,
          { yPercent: 110 },
          {
            yPercent: 0,
            duration: 1.0,
            ease: "power4.out",
            stagger: 0.12,
            delay: 0.08,
          },
        );
      }
      if (heroFades.length > 0) {
        gsap.fromTo(
          heroFades,
          { y: 24, autoAlpha: 0 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.9,
            ease: "power3.out",
            stagger: 0.09,
            delay: 0.35,
          },
        );
      }

      /* One gentle parallax: preview wrapper drifts up as hero leaves. */
      if (parallaxLayer) {
        gsap.to(parallaxLayer, {
          yPercent: -6,
          ease: "none",
          scrollTrigger: {
            trigger: "[data-hero-section]",
            start: "top top",
            end: "bottom top",
            scrub: 1.2,
          },
        });
      }

      /* Every H2: manual masked lines, once, on entry. */
      headings.forEach((heading) => {
        const lines = heading.querySelectorAll<HTMLElement>("[data-quiet-line]");
        if (lines.length === 0) return;
        gsap.fromTo(
          lines,
          { yPercent: 110 },
          {
            yPercent: 0,
            duration: 1.0,
            ease: "power4.out",
            stagger: 0.1,
            scrollTrigger: { trigger: heading, start: "top 84%", once: true },
          },
        );
      });

      /* Grouped copy/cards: fade up together, once, in reading order. */
      groups.forEach((group) => {
        const items = group.querySelectorAll<HTMLElement>("[data-quiet-item]");
        if (items.length === 0) return;
        gsap.fromTo(
          items,
          { y: 28, autoAlpha: 0 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.9,
            ease: "power3.out",
            stagger: 0.08,
            scrollTrigger: { trigger: group, start: "top 86%", once: true },
          },
        );
      });

      /* Standalone fade-ups (not part of a group). */
      singles.forEach((el) => {
        gsap.fromTo(
          el,
          { y: 28, autoAlpha: 0 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.9,
            ease: "power3.out",
            scrollTrigger: { trigger: el, start: "top 86%", once: true },
          },
        );
      });

      /* Queue timeline bars grow once, left to right. */
      if (bars.length > 0 && barsWrap) {
        gsap.fromTo(
          bars,
          { scaleX: 0 },
          {
            scaleX: 1,
            duration: 1.0,
            ease: "power3.out",
            stagger: 0.08,
            transformOrigin: "left center",
            scrollTrigger: { trigger: barsWrap, start: "top 86%", once: true },
          },
        );
      }
    }, root);

    return () => ctx.revert();
  }, []);

  function moveCard() {
    if (saving) return;
    setMoved((value) => !value);
    setSaving(true);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSaving(false), 700);
  }

  return (
    <div
      ref={rootRef}
      style={LANDING_LIGHT_TOKENS}
      className="min-h-screen bg-[var(--color-background)] font-normal text-[var(--color-foreground)]"
    >
      <header className="border-b border-[var(--color-border)]">
        <div className="mx-auto flex h-[68px] w-[min(1240px,calc(100%-64px))] items-center gap-5">
          <Link
            href="/prototypes/scroll"
            className={`inline-flex min-h-11 items-center text-sm font-medium text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] ${FOCUS_RING}`}
          >
            ← All scroll prototypes
          </Link>
          <span className="ml-auto hidden text-[12px] font-bold tracking-[0.14em] text-[var(--color-primary)] uppercase sm:block">
            C — Quiet cinematic
          </span>
          <Link
            href="/sign-in"
            className="inline-flex min-h-[38px] items-center justify-center rounded-sm bg-[var(--color-primary)] px-3.5 text-[13px] font-medium text-[var(--color-primary-foreground)] transition-opacity duration-150 ease-out hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
          >
            Start a board
          </Link>
        </div>
      </header>

      <main id="main">
        <section
          data-hero-section
          className="relative isolate overflow-hidden border-b border-[var(--color-border)]"
        >
          <div className="relative mx-auto grid w-[min(1240px,calc(100%-64px))] gap-12 pt-12 pb-12 sm:pt-16 sm:pb-16 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:items-start lg:gap-14">
            <div>
              <h1
                aria-label="Change a card. It is already there."
                className="max-w-[14ch] text-[clamp(3rem,5.2vw,4.75rem)] leading-[0.99] font-bold tracking-[-0.052em]"
              >
                <span aria-hidden="true">
                  <span className="block overflow-hidden pb-[0.08em] -mb-[0.08em]">
                    <span data-hero-line className="block will-change-transform">
                      Change a card.
                    </span>
                  </span>
                  <span className="block overflow-hidden pb-[0.08em] -mb-[0.08em]">
                    <span data-hero-line className="block will-change-transform">
                      It is already
                    </span>
                  </span>
                  <span className="block overflow-hidden pb-[0.08em] -mb-[0.08em]">
                    <span data-hero-line className="block will-change-transform">
                      there.
                    </span>
                  </span>
                </span>
              </h1>
              <p
                data-hero-fade
                className="mt-6 max-w-[39ch] text-lg leading-[1.5] tracking-[-0.015em] text-[var(--color-muted)] sm:text-[19px]"
              >
                A kanban board for two people editing one card.
              </p>
              <div data-hero-fade className="mt-8 flex flex-wrap items-center gap-5">
                <Link href="/sign-in" className={PRIMARY_BUTTON}>
                  Start a board
                </Link>
                <a
                  href="#sync"
                  className={`inline-flex min-h-11 items-center border-b border-[var(--color-border)]/30 text-sm font-medium transition-colors duration-150 ease-out hover:border-[var(--color-foreground)] ${FOCUS_RING}`}
                >
                  See the sync
                </a>
              </div>
              <p data-hero-fade className="mt-4 text-[13px] text-[var(--color-muted)]">
                Changes land under 400 milliseconds, without a refresh.
              </p>
            </div>

            {/* Parallax wrapper: translate only, inner preview carries the load fade. */}
            <div data-hero-parallax className="will-change-transform">
              <div data-hero-fade>
                <BoardPreview />
              </div>
            </div>
          </div>
        </section>

        <section
          id="sync"
          className="border-b border-[var(--color-foreground)] bg-[var(--color-wash)]"
        >
          <div className="mx-auto w-[min(1240px,calc(100%-64px))] py-[88px]">
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-16">
              <h2
                data-quiet-heading
                aria-label="Two windows. One move."
                className="max-w-[16ch] text-[clamp(34px,3.4vw,48px)] leading-[1.02] font-bold tracking-[-0.04em]"
              >
                <span aria-hidden="true">
                  <MaskedLine text="Two windows." />
                  <MaskedLine text="One move." />
                </span>
              </h2>
              <p
                data-quiet-fade
                className="max-w-[50ch] text-[17px] leading-[1.55] tracking-[-0.012em] text-[var(--color-muted)]"
              >
                Press the button. The card moves in both windows, and the badge
                reports the write.
              </p>
            </div>

            <div
              data-quiet-group
              className="mt-10 grid gap-5 lg:grid-cols-2"
            >
              <div data-quiet-item>
                <DemoWindow label="Your window" moved={moved} saving={saving} />
              </div>
              <div data-quiet-item>
                <DemoWindow label="Their window" moved={moved} saving={saving} />
              </div>
            </div>

            <div data-quiet-fade className="mt-7 flex flex-wrap items-center gap-4">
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
          </div>
        </section>

        <section className="border-b border-[var(--color-foreground)]">
          <div className="mx-auto w-[min(1240px,calc(100%-64px))] py-[88px]">
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-16">
              <h2
                data-quiet-heading
                aria-label="The queue holds what the network drops."
                className="max-w-[16ch] text-[clamp(34px,3.4vw,48px)] leading-[1.02] font-bold tracking-[-0.04em]"
              >
                <span aria-hidden="true">
                  <MaskedLine text="The queue holds" />
                  <MaskedLine text="what the network drops." />
                </span>
              </h2>
              <p
                data-quiet-fade
                className="max-w-[50ch] text-[17px] leading-[1.55] tracking-[-0.012em] text-[var(--color-muted)]"
              >
                Edits queue in the browser while the connection is gone. When it
                returns, the queue drains in order and the server sees each edit
                once.
              </p>
            </div>

            <div
              data-quiet-bars
              role="img"
              aria-label="Timeline. At zero seconds the connection drops while you keep editing. At seven seconds twenty edits sit in the local queue. At sixty seconds the connection returns. The queue drains and each edit is delivered once."
              className="mt-14 grid grid-cols-2 border-t border-[var(--color-foreground)] lg:grid-cols-4"
            >
              {QUEUE_STEPS.map((step) => (
                <div
                  key={step.time + step.title}
                  className="py-[22px] pr-6 not-last:border-b not-last:border-r not-last:border-[var(--color-rule)] lg:border-r lg:border-[var(--color-rule)] lg:border-b-0"
                >
                  <span className="block font-mono text-[12px] tracking-normal text-[var(--color-primary)] [font-variant-numeric:tabular-nums]">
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
                      data-quiet-bar
                      className={`block h-[3px] will-change-transform ${
                        step.accent
                          ? "bg-[var(--color-primary)]"
                          : "bg-[var(--color-foreground)]"
                      }`}
                      style={{ width: step.width, transformOrigin: "left center" }}
                    />
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="board" className="border-b border-[var(--color-foreground)]">
          <div className="mx-auto w-[min(1240px,calc(100%-64px))] py-[88px]">
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-16">
              <h2
                data-quiet-heading
                aria-label="A card is a small, complete record."
                className="max-w-[16ch] text-[clamp(34px,3.4vw,48px)] leading-[1.02] font-bold tracking-[-0.04em]"
              >
                <span aria-hidden="true">
                  <MaskedLine text="A card is a small," />
                  <MaskedLine text="complete record." />
                </span>
              </h2>
              <p
                data-quiet-fade
                className="max-w-[50ch] text-[17px] leading-[1.55] tracking-[-0.012em] text-[var(--color-muted)]"
              >
                The title is the least of it. Every card carries the label, the
                owner, the date, the conversation, and the person inside it.
              </p>
            </div>

            <div className="mt-14 grid items-start gap-[72px] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <div
                data-quiet-fade
                className="rounded-[6px] border border-[var(--color-foreground)] bg-[var(--color-background)] p-5 shadow-[10px_10px_0_0_var(--color-wash),10px_10px_0_1px_var(--color-rule)]"
              >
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
                  <span aria-hidden="true" className="size-[5px] rounded-full bg-current" />
                  ar is editing
                </span>
                <div className="mt-[22px] flex items-center gap-3 border-t border-[var(--color-rule)] pt-3.5 text-[12px] text-[var(--color-muted)]">
                  <Avatar initials="ar" tone="red" size="md" />
                  <span>Assignee</span>
                  <span>Due today</span>
                  <span className="ml-auto">4 comments</span>
                </div>
              </div>

              <div data-quiet-group className="border-t border-[var(--color-rule)]">
                {CARD_FACTS.map((fact) => (
                  <article
                    key={fact.title}
                    data-quiet-item
                    className="border-b border-[var(--color-rule)] py-[22px]"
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
              <h2
                data-quiet-heading
                aria-label="Access is a database fact."
                className="max-w-[17ch] text-[clamp(2.25rem,3.4vw,2.875rem)] leading-[1.02] font-bold tracking-[-0.045em]"
              >
                <span aria-hidden="true">
                  <MaskedLine text="Access is a" />
                  <MaskedLine text="database fact." />
                </span>
              </h2>
              <p
                data-quiet-fade
                className="mt-5 max-w-[45ch] text-[15px] leading-[1.6] text-[var(--color-muted)]"
              >
                Owners, admins, members, and viewers are enforced by row level
                security in Postgres.
              </p>
            </div>

            <dl data-quiet-group className="border-t border-[var(--color-border)]">
              {ROLES.map((role) => (
                <div
                  key={role.name}
                  data-quiet-item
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
            <h2
              data-quiet-heading
              aria-label="Put the next card on the board."
              className="max-w-[14ch] text-[clamp(2.5rem,4.8vw,4rem)] leading-[0.98] font-bold tracking-[-0.05em]"
            >
              <span aria-hidden="true">
                <MaskedLine text="Put the next card" />
                <MaskedLine text="on the board." />
              </span>
            </h2>
            <div data-quiet-group>
              <p
                data-quiet-item
                className="mt-5 max-w-[42ch] text-[15.5px] leading-[1.6] text-[var(--color-muted)]"
              >
                Start with one board. Invite the room when it is ready.
              </p>
              <div data-quiet-item className="mt-7">
                <Link href="/sign-in" className={PRIMARY_BUTTON}>
                  Start a board
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="py-7">
        <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-baseline gap-x-7 gap-y-3 px-5 sm:px-8">
          <Link
            href="/"
            className={`text-[15px] font-bold tracking-[-0.04em] ${FOCUS_RING}`}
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
              className={`text-[11px] text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] ${FOCUS_RING}`}
            >
              Board
            </a>
            <a
              href="#sync"
              className={`text-[11px] text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] ${FOCUS_RING}`}
            >
              Sync
            </a>
            <a
              href="#access"
              className={`text-[11px] text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] ${FOCUS_RING}`}
            >
              Access
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
