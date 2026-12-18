"use client";

import Link from "next/link";
import { useEffect, useRef, type CSSProperties } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

/* Variant B — Pinned acts. Lenis + GSAP pin: the sync section pins and
   scrubs the card move in both windows; board facts become a sticky stack.
   Fully visible with no JS and under reduced motion (early return, final
   state in markup; a noscript style unsticks the caption stack). */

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

const SYNC_CAPTIONS = [
  {
    num: "1",
    title: "Press the button.",
    body: "One click in one window starts the write.",
  },
  {
    num: "2",
    title: "Saving in both windows.",
    body: "The badge reports the write while it is in flight.",
  },
  {
    num: "3",
    title: "In progress, everywhere.",
    body: "Same card, same column, in both windows at once.",
  },
] as const;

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

const BOARD_FACTS = [
  {
    num: "01",
    title: "Labels, owner, date",
    body: "Every card carries its labels, one assignee, and a due date on the row. Drag the card and the record moves with it.",
  },
  {
    num: "02",
    title: "Comments and presence",
    body: "Threads open inside the card, so the reason for a change sits next to the change. Presence shows who is inside while they edit.",
  },
  {
    num: "03",
    title: "A title that stays put",
    body: "The title is the first line and stays readable at board scale — context around it, identity in front.",
  },
] as const;

const ROLES = [
  { name: "OWNER", detail: "Full control, billing, member invites." },
  { name: "ADMIN", detail: "Board settings and roles." },
  { name: "MEMBER", detail: "Edit cards and comment." },
  { name: "VIEWER", detail: "Read only." },
] as const;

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

function Tag({ label, accent = false }: { label: string; accent?: boolean }) {
  return (
    <span
      className={`inline-flex h-4 items-center rounded-[2px] border px-1.5 text-[9.5px] leading-none font-medium ${
        accent
          ? "border-[var(--color-red-soft)] bg-[var(--color-red-wash)] text-[var(--color-primary)]"
          : "border-[var(--color-rule)] bg-[var(--color-wash)] text-[var(--color-muted)]"
      }`}
    >
      {label}
    </span>
  );
}

/* The card that moves: one copy lives in In progress (leaves), one in Done
   (arrives). The scrub crossfades them at matching progress in both windows. */
function MovingCard() {
  return (
    <article className="rounded border border-[var(--color-primary)] bg-[var(--color-background)] p-2 shadow-[0_0_0_1px_var(--color-primary)] sm:p-[9px]">
      <div className="mb-1.5 flex flex-wrap gap-1">
        <Tag label="sync" accent />
      </div>
      <h4 className="text-[11px] leading-[1.35] font-medium tracking-[-0.008em] sm:text-[12px]">
        Drain the offline queue
      </h4>
      <p className="mt-1.5 text-[9.5px] leading-[1.4] text-[var(--color-faint)]">
        ar is editing
      </p>
    </article>
  );
}

function StaticCard({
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
          <Tag label={tag} accent={tagAccent} />
        </div>
      ) : null}
      <h4 className="text-[11px] leading-[1.35] font-medium tracking-[-0.008em] sm:text-[12px]">
        {title}
      </h4>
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
          <span
            aria-hidden="true"
            className="size-[5px] rounded-full bg-current"
          />
          Synced
        </span>
      </div>

      <div className="grid grid-cols-[1.25fr_0.75fr] content-start gap-2 bg-[var(--color-wash)] p-2.5 sm:gap-3 sm:p-3.5">
        <section aria-label={`In progress in ${label}`} className="min-w-0">
          <span className="block px-0.5 pb-2 text-[11px] font-bold">
            In progress
          </span>
          <StaticCard tag="board" title="Add a WIP limit per list" />
          <div
            data-sync-card-from
            className="sync-card-from mt-[7px] motion-reduce:hidden"
          >
            <MovingCard />
          </div>
        </section>

        <section aria-label={`Done in ${label}`} className="min-w-0">
          <span className="block px-0.5 pb-2 text-[11px] font-bold">Done</span>
          <StaticCard title="Write the reconnect test" />
          <StaticCard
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

function BoardPreview() {
  return (
    <div
      role="img"
      aria-label="Example Teammate board with three lists: Now, Next, and Done, with labels, assignees, due dates, and a live editing mark on one card."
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
          <div className="flex items-center justify-between px-0.5 pb-2">
            <h3 className="text-[11.5px] font-bold">Now</h3>
            <span className="font-mono text-[9px] text-[var(--color-faint)]">
              2
            </span>
          </div>
          <article className="rounded border border-[var(--color-primary)] bg-[var(--color-background)] p-[9px] shadow-[0_0_0_1px_var(--color-primary)]">
            <div className="mb-1.5 flex flex-wrap gap-1">
              <Tag label="sync" accent />
              <Tag label="backend" />
            </div>
            <h4 className="text-[12px] leading-[1.35] font-medium">
              Drain the offline queue on reconnect
            </h4>
            <span className="mt-[7px] inline-flex items-center gap-1 text-[9px] text-[var(--color-primary)]">
              <span aria-hidden="true" className="size-1 rounded-full bg-current" />
              ar is editing
            </span>
            <div className="mt-2 flex items-center gap-2 text-[9.5px] text-[var(--color-faint)]">
              <span className="text-[var(--color-muted)]">Today</span>
              <span className="ml-auto">
                <Avatar initials="ar" size="xs" />
              </span>
            </div>
          </article>
          <StaticCard
            className="mt-[7px]"
            tag="board"
            title="Add a WIP limit per list"
          />
        </section>

        <section aria-label="Next" className="min-w-0">
          <div className="flex items-center justify-between px-0.5 pb-2">
            <h3 className="text-[11.5px] font-bold">Next</h3>
            <span className="font-mono text-[9px] text-[var(--color-faint)]">
              2
            </span>
          </div>
          <StaticCard tag="presence" title="Presence clears two minutes after exit" />
          <StaticCard
            className="mt-[7px]"
            tag="sync"
            tagAccent
            title="Show the saving badge during a write"
          />
        </section>

        <section aria-label="Done" className="min-w-0">
          <div className="flex items-center justify-between px-0.5 pb-2">
            <h3 className="text-[11.5px] font-bold">Done</h3>
            <span className="font-mono text-[9px] text-[var(--color-faint)]">
              2
            </span>
          </div>
          <StaticCard title="Write the reconnect test" />
          <StaticCard
            className="mt-[7px]"
            title="Keyboard shortcut for quick add"
          />
        </section>
      </div>

      <div className="flex h-[34px] items-center gap-3 border-t border-[var(--color-rule)] px-3.5 text-[9.5px] text-[var(--color-faint)]">
        <span className="inline-flex items-center gap-1 text-[var(--color-muted)]">
          <span
            aria-hidden="true"
            className="size-[5px] rounded-full bg-current"
          />
          Synced
        </span>
        <span>2 online</span>
        <span className="ml-auto">last write just now</span>
      </div>
    </div>
  );
}

export function StickyScrollPrototype() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    gsap.registerPlugin(ScrollTrigger);

    const lenis = new Lenis({
      lerp: 0.08,
      smoothWheel: true,
      wheelMultiplier: 0.9,
      anchors: true,
    });
    lenis.on("scroll", ScrollTrigger.update);
    const raf = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);

    const onLoad = () => {
      ScrollTrigger.refresh();
    };
    window.addEventListener("load", onLoad);

    const ctx = gsap.context(() => {
      /* Hero: simple fade-up once on load, no scrub. */
      const heroItems = root.querySelectorAll<HTMLElement>("[data-hero-fade]");
      if (heroItems.length > 0) {
        gsap.fromTo(
          heroItems,
          { y: 26, autoAlpha: 0 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.95,
            ease: "power3.out",
            stagger: 0.09,
          },
        );
      }

      /* SYNC ACT (pinned): captions crossfade/slide while the shared card
         leaves In progress and lands in Done, in both windows at once. */
      const syncSection =
        root.querySelector<HTMLElement>("[data-sync-pin]");
      if (syncSection) {
        const caps = Array.from(
          syncSection.querySelectorAll<HTMLElement>("[data-sync-caption]"),
        );
        const fromCards = syncSection.querySelectorAll<HTMLElement>(
          "[data-sync-card-from]",
        );
        const toCards =
          syncSection.querySelectorAll<HTMLElement>("[data-sync-card-to]");
        const [cap0, cap1, cap2] = caps;

        if (cap0 && cap1 && cap2 && fromCards.length > 0 && toCards.length > 0) {
          gsap.set([cap1, cap2], { autoAlpha: 0, y: 16 });
          gsap.set(toCards, { autoAlpha: 0, y: 20 });

          gsap
            .timeline({
              scrollTrigger: {
                trigger: syncSection,
                start: "top top",
                end: "+=160%",
                scrub: 1,
                pin: true,
                anticipatePin: 1,
                invalidateOnRefresh: true,
              },
            })
            .to(cap0, { autoAlpha: 0, y: -16, duration: 0.8, ease: "none" }, 0.6)
            .fromTo(
              cap1,
              { autoAlpha: 0, y: 16 },
              { autoAlpha: 1, y: 0, duration: 0.8, ease: "none", immediateRender: false },
              0.9,
            )
            .to(
              fromCards,
              { autoAlpha: 0, y: 28, duration: 1.2, ease: "none" },
              1.0,
            )
            .fromTo(
              toCards,
              { autoAlpha: 0, y: 20 },
              { autoAlpha: 1, y: 0, duration: 1.2, ease: "none", immediateRender: false },
              1.3,
            )
            .to(cap1, { autoAlpha: 0, y: -16, duration: 0.8, ease: "none" }, 2.4)
            .fromTo(
              cap2,
              { autoAlpha: 0, y: 16 },
              { autoAlpha: 1, y: 0, duration: 0.8, ease: "none", immediateRender: false },
              2.7,
            )
            .to({}, { duration: 0.8 }, 3.5);
        }
      }

      /* BOARD STACK: each panel sticks; the scrub shrinks/dims the panel
         underneath as the next one arrives and sticks above it. */
      const panels = Array.from(
        root.querySelectorAll<HTMLElement>("[data-board-panel]"),
      );
      panels.forEach((panel, index) => {
        const next = panels[index + 1];
        if (!next) return;
        gsap.to(panel, {
          scale: 0.96,
          opacity: 0.55,
          transformOrigin: "center top",
          ease: "none",
          scrollTrigger: {
            trigger: next,
            start: "top bottom",
            end: "top 12%",
            scrub: 1,
          },
        });
      });

      /* Queue, access, finale headings/board heading: fade-up once. */
      root
        .querySelectorAll<HTMLElement>("[data-sticky-reveal]")
        .forEach((el) => {
          gsap.fromTo(
            el,
            { y: 28, autoAlpha: 0 },
            {
              y: 0,
              autoAlpha: 1,
              duration: 0.9,
              ease: "power3.out",
              scrollTrigger: { trigger: el, start: "top 82%", once: true },
            },
          );
        });
    }, root);

    return () => {
      window.removeEventListener("load", onLoad);
      ctx.revert();
      gsap.ticker.remove(raf);
      lenis.destroy();
    };
  }, []);

  return (
    <div
      ref={rootRef}
      style={LANDING_LIGHT_TOKENS}
      className="min-h-screen bg-[var(--color-background)] font-normal text-[var(--color-foreground)]"
    >
      {/* No-JS fallback: captions unstack, only the final (Done) card shows. */}
      <noscript>
        <style>{`.sync-cap-wrap{height:auto!important}.sync-cap{position:static!important;margin-bottom:22px}.sync-card-from{display:none!important}`}</style>
      </noscript>

      <header className="border-b border-[var(--color-border)]">
        <div className="mx-auto flex h-[68px] w-[min(1240px,calc(100%-64px))] items-center gap-5">
          <Link
            href="/prototypes/scroll"
            className={`inline-flex min-h-11 items-center text-sm font-medium text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] ${FOCUS_RING}`}
          >
            ← All scroll prototypes
          </Link>
          <span className="ml-auto hidden text-[12px] font-bold tracking-[0.14em] text-[var(--color-primary)] uppercase sm:block">
            B — Pinned acts
          </span>
          <Link
            href="/sign-in"
            className="inline-flex min-h-[38px] items-center justify-center rounded-sm bg-[var(--color-primary)] px-3.5 text-[13px] font-medium text-[var(--color-primary-foreground)] transition-opacity duration-150 ease-out hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
          >
            Start a board
          </Link>
        </div>
      </header>

      <main>
        {/* HERO — fade-up once, no scrub. */}
        <section className="border-b border-[var(--color-border)]">
          <div className="mx-auto grid w-[min(1240px,calc(100%-64px))] gap-12 pt-14 pb-14 sm:pt-20 sm:pb-20 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:items-start lg:gap-14">
            <div>
              <h1
                data-hero-fade
                className="max-w-[14ch] text-[clamp(3rem,5.2vw,4.75rem)] leading-[0.99] font-bold tracking-[-0.052em] text-balance"
              >
                Change a card. It is already there.
              </h1>
              <p
                data-hero-fade
                className="mt-6 max-w-[39ch] text-lg leading-[1.5] tracking-[-0.015em] text-[var(--color-muted)] sm:text-[19px]"
              >
                A kanban board for two people editing one card.
              </p>
              <div
                data-hero-fade
                className="mt-8 flex flex-wrap items-center gap-5"
              >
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
              <p
                data-hero-fade
                className="mt-4 text-[13px] text-[var(--color-muted)]"
              >
                Changes land under 400 milliseconds, without a refresh.
              </p>
            </div>

            <div data-hero-fade>
              <BoardPreview />
            </div>
          </div>
        </section>

        {/* SYNC ACT — pinned, scrubbed card move in both windows. */}
        <section
          id="sync"
          data-sync-pin
          className="border-b border-[var(--color-foreground)] bg-[var(--color-wash)]"
        >
          <div className="mx-auto flex min-h-svh w-[min(1240px,calc(100%-64px))] flex-col justify-center py-14 sm:py-16">
            <div className="grid gap-4 lg:grid-cols-2 lg:items-end lg:gap-16">
              <h2 className="max-w-[16ch] text-[clamp(30px,3.4vw,48px)] leading-[1.02] font-bold tracking-[-0.04em] text-balance">
                Two windows. One move.
              </h2>
              <p className="max-w-[50ch] text-[15px] leading-[1.55] tracking-[-0.012em] text-[var(--color-muted)] sm:text-[17px]">
                Press the button. The card moves in both windows, and the
                badge reports the write.
              </p>
            </div>

            <div className="mt-8 grid flex-1 items-center gap-8 sm:mt-10 lg:mt-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-14">
              {/* Left: step captions, stacked; scrub crossfades them. */}
              <div>
                <div
                  data-sync-captions
                  className="sync-cap-wrap relative h-[150px] motion-reduce:h-auto sm:h-[138px]"
                >
                  {SYNC_CAPTIONS.map((caption) => (
                    <div
                      key={caption.num}
                      data-sync-caption
                      className="sync-cap absolute inset-0 motion-reduce:static motion-reduce:mb-6"
                    >
                      <span className="font-mono text-[13px] font-medium text-[var(--color-primary)] [font-variant-numeric:tabular-nums]">
                        {caption.num}
                      </span>
                      <h3 className="mt-2 max-w-[18ch] text-[clamp(24px,2.6vw,36px)] leading-[1.08] font-bold tracking-[-0.035em] text-balance">
                        {caption.title}
                      </h3>
                      <p className="mt-2.5 max-w-[38ch] text-[15px] leading-[1.55] text-[var(--color-muted)]">
                        {caption.body}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="mt-2 hidden font-mono text-[11px] tracking-[0.14em] text-[var(--color-faint)] uppercase motion-reduce:hidden lg:block">
                  Keep scrolling — the act scrubs both ways
                </p>
              </div>

              {/* Right: the two windows. */}
              <div className="grid grid-cols-2 gap-3 sm:gap-5">
                <SyncWindow label="Your window" />
                <SyncWindow label="Their window" />
              </div>
            </div>
          </div>
        </section>

        {/* QUEUE — once reveals only. */}
        <section className="border-b border-[var(--color-foreground)]">
          <div className="mx-auto w-[min(1240px,calc(100%-64px))] py-[88px]">
            <h2
              data-sticky-reveal
              className="max-w-[16ch] text-[clamp(34px,3.4vw,48px)] leading-[1.02] font-bold tracking-[-0.04em] text-balance"
            >
              The queue holds what the network drops.
            </h2>

            <div
              role="img"
              aria-label="Timeline. At zero seconds the connection drops while you keep editing. At seven seconds twenty edits sit in the local queue. At one minute the connection returns and the queue starts to drain. Each edit is then delivered once."
              className="mt-14 grid grid-cols-2 border-t border-[var(--color-foreground)] lg:grid-cols-4"
            >
              {QUEUE_STEPS.map((step) => (
                <div
                  key={step.time}
                  data-sticky-reveal
                  className="py-[22px] pr-6 not-last:border-b not-last:border-r not-last:border-[var(--color-rule)] lg:border-r lg:border-[var(--color-rule)] lg:border-b-0"
                >
                  <span className="block font-mono text-[12px] text-[var(--color-primary)] [font-variant-numeric:tabular-nums]">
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
                      className={`block h-[3px] ${step.accent ? "bg-[var(--color-primary)]" : "bg-[var(--color-foreground)]"}`}
                      style={{ width: step.width }}
                    />
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* BOARD — facts as a sticky stack. */}
        <section
          id="board"
          className="border-b border-[var(--color-foreground)]"
        >
          <div className="mx-auto w-[min(1240px,calc(100%-64px))] py-[88px]">
            <h2
              data-sticky-reveal
              className="max-w-[16ch] text-[clamp(34px,3.4vw,48px)] leading-[1.02] font-bold tracking-[-0.04em] text-balance"
            >
              A card is a small, complete record.
            </h2>

            <div className="relative mx-auto mt-14 max-w-[880px] pb-[12vh]">
              {BOARD_FACTS.map((fact, index) => (
                <article
                  key={fact.num}
                  data-board-panel
                  className="sticky top-[12vh] mb-[16vh] flex min-h-[52vh] flex-col justify-center rounded-[6px] border border-[var(--color-foreground)] bg-[var(--color-surface)] p-6 shadow-[10px_10px_0_0_var(--color-wash),10px_10px_0_1px_var(--color-rule)] motion-reduce:static sm:p-10 last:mb-0"
                >
                  <span className="font-mono text-[12px] font-medium text-[var(--color-primary)] [font-variant-numeric:tabular-nums]">
                    {fact.num}
                  </span>
                  <h3 className="mt-4 max-w-[20ch] text-[clamp(28px,3.4vw,44px)] leading-[1.05] font-bold tracking-[-0.04em] text-balance">
                    {fact.title}
                  </h3>
                  <p className="mt-4 max-w-[52ch] text-[16px] leading-[1.6] text-[var(--color-muted)] sm:text-[17px]">
                    {fact.body}
                  </p>

                  {index === 0 ? (
                    <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-[var(--color-rule)] pt-5 text-[12px] text-[var(--color-muted)]">
                      <Tag label="sync" accent />
                      <Tag label="backend" />
                      <Tag label="priority" />
                      <span className="ml-auto inline-flex items-center gap-1.5">
                        <Avatar initials="ar" tone="red" size="xs" />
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
                        The title line — first, and fixed in place.
                      </p>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ACCESS — once reveals only. */}
        <section
          id="access"
          className="border-b border-[var(--color-border)]"
        >
          <div className="mx-auto grid w-[min(1240px,calc(100%-64px))] gap-10 py-[88px] lg:grid-cols-2 lg:gap-14">
            <div data-sticky-reveal>
              <h2 className="max-w-[17ch] text-[clamp(2.25rem,3.4vw,2.875rem)] leading-[1.02] font-bold tracking-[-0.045em] text-balance">
                Access is a database fact.
              </h2>
              <p className="mt-5 max-w-[45ch] text-[16px] leading-[1.6] text-[var(--color-muted)]">
                Owners, admins, members, and viewers are enforced by row
                level security in Postgres.
              </p>
            </div>

            <dl
              data-sticky-reveal
              className="border-t border-[var(--color-border)]"
            >
              {ROLES.map((role) => (
                <div
                  key={role.name}
                  className="grid grid-cols-[96px_minmax(0,1fr)] items-baseline gap-3 border-b border-[var(--color-border)]/15 py-3.5"
                >
                  <dt className="text-[12px] font-bold tracking-[0.08em]">
                    {role.name}
                  </dt>
                  <dd className="text-[14px] leading-[1.5] text-[var(--color-muted)]">
                    {role.detail}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* FINALE — once reveal only. */}
        <section className="border-b border-[var(--color-border)]">
          <div
            data-sticky-reveal
            className="mx-auto w-[min(1240px,calc(100%-64px))] px-0 py-20 sm:py-24"
          >
            <h2 className="max-w-[14ch] text-[clamp(2.5rem,4.8vw,4rem)] leading-[0.98] font-bold tracking-[-0.05em] text-balance">
              Put the next card on the board.
            </h2>
            <p className="mt-5 max-w-[42ch] text-[16px] leading-[1.6] text-[var(--color-muted)]">
              Start with one board. Invite the room when it is ready.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link href="/sign-in" className={PRIMARY_BUTTON}>
                Start a board
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="py-7">
        <div className="mx-auto flex w-[min(1240px,calc(100%-64px))] flex-wrap items-baseline gap-x-7 gap-y-3">
          <span className="text-[15px] font-bold tracking-[-0.04em]">
            Teammate<span className="text-[var(--color-primary)]">.</span>
          </span>
          <span className="font-mono text-[10px] text-[var(--color-muted)]">
            Prototype B — Pinned acts
          </span>
          <Link
            href="/prototypes/scroll"
            className={`ml-auto inline-flex min-h-11 items-center text-sm font-medium text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] ${FOCUS_RING}`}
          >
            ← All scroll prototypes
          </Link>
        </div>
      </footer>
    </div>
  );
}
