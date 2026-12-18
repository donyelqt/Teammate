"use client";

import Link from "next/link";
import { useEffect, useRef, type CSSProperties } from "react";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

/* Pin the landing light values for this subtree, same as the real landing
   page, so the prototype reads identically in either OS scheme. */
const LIGHT_TOKENS = {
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

const PRIMARY_HEX = "#b3261e";
const MUTED_HEX = "#6b6862";

const PRIMARY_BUTTON =
  "inline-flex min-h-11 items-center justify-center rounded-[4px] bg-[var(--color-primary)] px-5 text-[14px] font-medium tracking-[-0.14px] text-[var(--color-primary-foreground)] transition-opacity duration-150 ease-out hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]";

const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]";

const QUEUE_STEPS = [
  {
    clock: "00:00",
    title: "Connection drops",
    body: "You keep editing. Nothing blocks.",
    fill: 0.22,
  },
  {
    clock: "00:07",
    title: "20 edits queued",
    body: "Every edit waits in the browser, in order.",
    fill: 0.64,
  },
  {
    clock: "01:00",
    title: "Connection returns",
    body: "The queue starts to drain.",
    fill: 0.64,
  },
  {
    clock: "01:00+",
    title: "Delivered once",
    body: "Each edit lands once. Nothing lost, nothing duplicated.",
    fill: 1,
  },
] as const;

const BOARD_FACTS = [
  {
    title: "Labels, owner, date",
    body: "Labels, one owner, and a due date live on the card itself, so the whole record travels when the card moves.",
  },
  {
    title: "Comments and presence",
    body: "Threads open inside the card and presence shows who is editing now, so the reason for a change sits next to the change.",
  },
  {
    title: "A title that stays put",
    body: "Rename in place. The title never drifts from the row underneath it, wherever the card is dropped.",
  },
] as const;

const ROLES = [
  { name: "OWNER", detail: "Full control, billing, member invites." },
  { name: "ADMIN", detail: "Board settings and roles." },
  { name: "MEMBER", detail: "Edit cards and comment." },
  { name: "VIEWER", detail: "Read only." },
] as const;

/**
 * Split a heading into masked words in place: each word gets an
 * overflow-hidden wrapper and an inner span the reveal can lift.
 * Plain x/y only — no CSS hiding, so the heading stays fully visible
 * if this never runs.
 */
function splitWords(heading: HTMLElement): HTMLElement[] {
  const text = heading.textContent?.trim() ?? "";
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  heading.setAttribute("aria-label", text);
  heading.textContent = "";

  const inners: HTMLElement[] = [];
  words.forEach((word, index) => {
    const mask = document.createElement("span");
    mask.setAttribute("aria-hidden", "true");
    mask.className = "inline-block overflow-hidden align-bottom";

    const inner = document.createElement("span");
    inner.className = "inline-block will-change-transform";
    inner.textContent = word;

    mask.appendChild(inner);
    heading.appendChild(mask);
    if (index < words.length - 1) {
      heading.appendChild(document.createTextNode(" "));
    }
    inners.push(inner);
  });

  return inners;
}

let scrollTriggerRegistered = false;

function MiniWindow({ label }: { label: string }) {
  return (
    <div
      data-fade
      className="overflow-hidden rounded-[8px] border border-[var(--color-rule-strong)] bg-[var(--color-background)]"
      aria-label={`${label} — synced`}
    >
      <div className="flex h-[42px] items-center gap-2.5 border-b border-[var(--color-rule)] px-3.5 text-[12px] font-medium">
        <span>{label}</span>
        <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--color-primary)]">
          <span aria-hidden="true" className="size-1 rounded-full bg-current" />
          Synced
        </span>
      </div>
      <div className="grid gap-2.5 bg-[var(--color-wash)] p-3 sm:grid-cols-2">
        <div>
          <p className="px-0.5 pb-2 text-[11.5px] font-bold">In progress</p>
          <div className="rounded border border-[var(--color-primary)] bg-[var(--color-background)] p-[9px] shadow-[0_0_0_1px_var(--color-primary)]">
            <p className="text-[12px] leading-[1.35] font-medium">
              Drain the offline queue on reconnect
            </p>
            <p className="mt-1.5 text-[9.5px] text-[var(--color-faint)]">
              ar is editing
            </p>
          </div>
        </div>
        <div>
          <p className="px-0.5 pb-2 text-[11.5px] font-bold">Done</p>
          <div className="rounded border border-[var(--color-rule)] bg-[var(--color-background)] p-[9px]">
            <p className="text-[12px] leading-[1.35] font-medium text-[var(--color-muted)]">
              Add a WIP limit per list
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ClockScrollPrototype() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) return;

    if (!scrollTriggerRegistered) {
      gsap.registerPlugin(ScrollTrigger);
      scrollTriggerRegistered = true;
    }
    gsap.ticker.lagSmoothing(0);

    const lenis = new Lenis({
      lerp: 0.08,
      smoothWheel: true,
      wheelMultiplier: 0.9,
      anchors: true,
    });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number): void => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const q = <T extends Element>(selector: string): T[] =>
      Array.from(root.querySelectorAll<T>(selector));
    const heroEl = root.querySelector("[data-hero]") ?? root;
    const factListEl = root.querySelector("[data-fact-list]") ?? root;
    const roleListEl = root.querySelector("[data-role-list]") ?? root;
    const finaleEl = root.querySelector("[data-finale]") ?? root;

    /* Progress of the pinned queue, written once per ScrollTrigger update and
       read by the timeline's own onUpdate. No React state per frame. */
    const pinnedRef = { progress: 0 };

    const ctx = gsap.context(() => {
      /* Whole-page progress hairline. */
      gsap.fromTo(
        q("[data-progress]"),
        { scaleX: 0 },
        {
          scaleX: 1,
          ease: "none",
          scrollTrigger: {
            trigger: root,
            start: "top top",
            end: "bottom bottom",
            scrub: 1,
          },
        },
      );

      /* Hero entrance: board card first, then masked lines, sub, CTA. */
      const heroLines = q<HTMLElement>("[data-hero-line]");
      gsap.set(heroLines, { yPercent: 110 });

      gsap
        .timeline({ defaults: { ease: "power4.out" } })
        .fromTo(
          q("[data-hero-card]"),
          { y: 24, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.9 },
          0,
        )
        .to(heroLines, { yPercent: 0, duration: 1, stagger: 0.11 }, "-=0.55")
        .fromTo(
          q("[data-hero-sub]"),
          { y: 16, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.75, ease: "power3.out" },
          "-=0.6",
        )
        .fromTo(
          q("[data-hero-cta]"),
          { y: 16, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.75, ease: "power3.out" },
          "-=0.55",
        );

      /* Hero exit scrub: copy lifts away, board drifts slower. */
      gsap.to(q("[data-hero-copy]"), {
        y: -40,
        ease: "none",
        scrollTrigger: {
          trigger: heroEl,
          start: "top top",
          end: "bottom top",
          scrub: 1,
        },
      });
      gsap.to(q("[data-hero-card]"), {
        yPercent: -8,
        ease: "none",
        scrollTrigger: {
          trigger: heroEl,
          start: "top top",
          end: "bottom top",
          scrub: 1,
        },
      });

      /* Section headings: runtime word split, masked reveal once. */
      q<HTMLElement>("[data-split]").forEach((heading) => {
        const words = splitWords(heading);
        if (words.length === 0) return;
        gsap.set(words, { yPercent: 110 });
        gsap.to(words, {
          yPercent: 0,
          duration: 1,
          ease: "power4.out",
          stagger: 0.055,
          scrollTrigger: { trigger: heading, start: "top 84%", once: true },
        });
      });

      /* Body copy and static blocks fade up once. */
      q("[data-fade]").forEach((el) => {
        gsap.fromTo(
          el,
          { y: 24, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.9,
            ease: "power3.out",
            scrollTrigger: { trigger: el, start: "top 82%", once: true },
          },
        );
      });

      /* Fact and role rows stagger in once. */
      const staggerOnce = (selector: string, trigger: Element | undefined) => {
        const rows = q(selector);
        if (rows.length === 0 || !trigger) return;
        gsap.set(rows, { y: 24, opacity: 0 });
        gsap.to(rows, {
          y: 0,
          opacity: 1,
          duration: 0.85,
          ease: "power3.out",
          stagger: 0.09,
          scrollTrigger: { trigger, start: "top 85%", once: true },
        });
      };
      staggerOnce("[data-fact-row]", factListEl);
      staggerOnce("[data-role-row]", roleListEl);

      /* Finale settles in on scrub. */
      gsap.fromTo(
        q("[data-finale-heading]"),
        { yPercent: 12, opacity: 0 },
        {
          yPercent: 0,
          opacity: 1,
          ease: "none",
          scrollTrigger: {
            trigger: finaleEl,
            start: "top 88%",
            end: "center 55%",
            scrub: 1,
          },
        },
      );

      /* ---- GRAFT: pinned offline clock over the queue ---- */
      const pinEl = root.querySelector<HTMLElement>("[data-clock-pin]");
      const steps = q<HTMLElement>("[data-step]");
      const times = q<HTMLElement>("[data-step-time]");
      const bars = q<HTMLElement>("[data-bar]");
      const clockEl = root.querySelector<HTMLElement>("[data-clock]");

      if (pinEl && steps.length === QUEUE_STEPS.length) {
        let labelIndex = -1;

        /* Static resting state: one active beat, others dimmed, every bar at
           zero. The bars keep an inline width (see the JSX) so a visitor with
           reduced motion or no JS still sees four filled tracks. */
        gsap.set(steps, { opacity: 0.35, y: 16 });
        gsap.set(bars, { scaleX: 0, transformOrigin: "left center" });
        gsap.set(times, { color: MUTED_HEX });

        const tl = gsap.timeline({
          defaults: { ease: "power3.out" },
          scrollTrigger: {
            trigger: pinEl,
            start: "top top",
            end: "+=200%",
            pin: true,
            scrub: 1,
            anticipatePin: 1,
            onUpdate: (self) => {
              pinnedRef.progress = self.progress;
            },
          },
          onUpdate: () => {
            if (!clockEl) return;
            const total = QUEUE_STEPS.length;
            const index = Math.min(
              total - 1,
              Math.max(0, Math.floor(pinnedRef.progress * total)),
            );
            if (index === labelIndex) return;
            labelIndex = index;
            clockEl.textContent = QUEUE_STEPS[index]?.clock ?? "";
          },
        });

        /* Steps rise as the pin engages. */
        tl.to(steps, { y: 0, duration: 0.45, stagger: 0.07 }, 0);

        /* One beat per step: dim the rest, lift this one, fill its bar, tint
           its timestamp. Later bars stay filled once used. */
        QUEUE_STEPS.forEach((_, index) => {
          const stepEl = steps[index];
          const timeEl = times[index];
          const barEl = bars[index];
          if (!stepEl || !timeEl || !barEl) return;
          tl.to(steps, { opacity: 0.35, duration: 0.3 }, index);
          tl.to(stepEl, { opacity: 1, duration: 0.3 }, index);
          tl.to(times, { color: MUTED_HEX, duration: 0.3 }, index);
          tl.to(timeEl, { color: PRIMARY_HEX, duration: 0.3 }, index);
          tl.to(barEl, { scaleX: 1, duration: 0.6, ease: "power2.out" }, index);
        });
      }
    }, root);

    ScrollTrigger.refresh();

    return () => {
      ctx.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, []);

  return (
    <div
      ref={rootRef}
      style={LIGHT_TOKENS}
      className="min-h-screen bg-[var(--color-background)] font-normal text-[var(--color-foreground)]"
    >
      {/* Whole-page progress hairline */}
      <div
        aria-hidden="true"
        data-progress
        className="fixed inset-x-0 top-0 z-50 h-[2px] origin-left bg-[var(--color-primary)]"
      />

      <header className="border-b border-[var(--color-border)] bg-[var(--color-background)]">
        <div className="mx-auto flex h-[68px] w-[min(1240px,calc(100%-64px))] items-center gap-5">
          <Link
            href="/prototypes/scroll"
            className={`text-sm font-medium text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] ${FOCUS_RING}`}
          >
            ← All scroll prototypes
          </Link>
          <nav aria-label="Page" className="ml-auto hidden items-center gap-6 md:flex">
            <a
              href="#sync"
              className={`text-sm font-medium text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] ${FOCUS_RING}`}
            >
              Sync
            </a>
            <a
              href="#board"
              className={`text-sm font-medium text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] ${FOCUS_RING}`}
            >
              The board
            </a>
            <a
              href="#access"
              className={`text-sm font-medium text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-foreground)] ${FOCUS_RING}`}
            >
              Access
            </a>
          </nav>
          <Link
            href="/sign-in"
            className={`inline-flex min-h-[38px] items-center justify-center rounded-[4px] bg-[var(--color-primary)] px-3.5 text-[13px] font-medium text-[var(--color-primary-foreground)] transition-opacity duration-150 ease-out hover:opacity-90 ${FOCUS_RING} md:ml-2`}
          >
            Start a board
          </Link>
        </div>
      </header>

      <main>
        {/* HERO */}
        <section
          data-hero
          className="relative isolate overflow-hidden border-b border-[var(--color-border)]"
        >
          <div className="relative mx-auto grid w-[min(1240px,calc(100%-64px))] gap-12 pt-12 pb-12 sm:pt-16 sm:pb-16 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:items-start lg:gap-14">
            <div data-hero-copy>
              <h1
                aria-label="Change a card. It is already there."
                className="max-w-[14ch] text-[clamp(3rem,5.2vw,4.75rem)] leading-[0.99] font-bold tracking-[-0.052em] text-balance"
              >
                <span aria-hidden="true" className="block overflow-hidden">
                  <span data-hero-line className="block will-change-transform">
                    Change a card.
                  </span>
                </span>
                <span aria-hidden="true" className="block overflow-hidden">
                  <span data-hero-line className="block will-change-transform">
                    It is already
                  </span>
                </span>
                <span aria-hidden="true" className="block overflow-hidden">
                  <span data-hero-line className="block will-change-transform">
                    there.
                  </span>
                </span>
              </h1>
              <p
                data-hero-sub
                className="mt-6 max-w-[39ch] text-lg leading-[1.5] tracking-[-0.015em] text-[var(--color-muted)] sm:text-[19px]"
              >
                A kanban board for two people editing one card.
              </p>
              <div data-hero-cta>
                <div className="mt-8 flex flex-wrap items-center gap-5">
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
                <p className="mt-4 text-[13px] text-[var(--color-muted)]">
                  Changes land under 400 milliseconds, without a refresh.
                </p>
              </div>
            </div>

            {/* Board preview card */}
            <div
              data-hero-card
              role="img"
              aria-label="Example board with Now, Next, and Done columns. One card is highlighted as being edited."
              className="overflow-hidden rounded-[8px] border border-[var(--color-rule-strong)] bg-[var(--color-background)] shadow-[0_1px_0_rgba(23,22,20,0.04)]"
            >
              <div className="flex h-[46px] items-center gap-2.5 border-b border-[var(--color-rule)] px-3.5 text-[12px] font-medium">
                <span>Launch</span>
                <span aria-hidden="true" className="text-[var(--color-rule-strong)]">
                  /
                </span>
                <span className="text-[var(--color-faint)]">Product</span>
                <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap text-[var(--color-primary)]">
                  <span aria-hidden="true" className="size-1 rounded-full bg-current" />
                  2 editing
                </span>
              </div>
              <div className="grid gap-2.5 bg-[var(--color-wash)] p-3 sm:grid-cols-3">
                <section aria-label="Now" className="min-w-0">
                  <p className="px-0.5 pb-2 text-[11.5px] font-bold">Now</p>
                  <div className="rounded border border-[var(--color-primary)] bg-[var(--color-background)] p-[9px] shadow-[0_0_0_1px_var(--color-primary),0_1px_1px_rgba(23,22,20,0.03)]">
                    <div className="mb-1.5 flex flex-wrap gap-1">
                      <span className="inline-flex h-4 items-center rounded-[2px] border border-[var(--color-red-soft)] bg-[var(--color-red-wash)] px-1.5 text-[9.5px] leading-none font-medium text-[var(--color-primary)]">
                        sync
                      </span>
                    </div>
                    <p className="text-[12px] leading-[1.35] font-medium">
                      Drain the offline queue on reconnect
                    </p>
                    <p className="mt-[7px] text-[9px] tracking-[-0.005em] text-[var(--color-primary)]">
                      ar is editing
                    </p>
                  </div>
                </section>
                <section aria-label="Next" className="min-w-0">
                  <p className="px-0.5 pb-2 text-[11.5px] font-bold">Next</p>
                  <div className="rounded border border-[var(--color-rule)] bg-[var(--color-background)] p-[9px] shadow-[0_1px_1px_rgba(23,22,20,0.03)]">
                    <div className="mb-1.5 flex flex-wrap gap-1">
                      <span className="inline-flex h-4 items-center rounded-[2px] border border-[var(--color-rule)] bg-[var(--color-wash)] px-1.5 text-[9.5px] leading-none font-medium text-[var(--color-muted)]">
                        board
                      </span>
                    </div>
                    <p className="text-[12px] leading-[1.35] font-medium">
                      Add a WIP limit per list
                    </p>
                  </div>
                </section>
                <section aria-label="Done" className="min-w-0">
                  <p className="px-0.5 pb-2 text-[11.5px] font-bold">Done</p>
                  <div className="grid min-h-[72px] place-items-center rounded border border-dashed border-[var(--color-rule-strong)] px-2 text-center text-[10px] text-[var(--color-faint)]">
                    Nothing here yet
                  </div>
                </section>
              </div>
            </div>
          </div>
        </section>

        {/* SYNC */}
        <section
          id="sync"
          className="scroll-mt-[76px] border-b border-[var(--color-foreground)] bg-[var(--color-wash)]"
        >
          <div className="mx-auto w-[min(1240px,calc(100%-64px))] py-[88px]">
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-16">
              <h2
                data-split
                className="max-w-[16ch] text-[clamp(34px,3.4vw,48px)] leading-[1.02] font-bold tracking-[-0.04em] text-balance"
              >
                Two windows. One move.
              </h2>
              <p
                data-fade
                className="max-w-[50ch] text-[17px] leading-[1.55] tracking-[-0.012em] text-[var(--color-muted)]"
              >
                Press the button. The card moves in both windows, and the badge
                reports the write.
              </p>
            </div>

            <div className="mt-10 grid gap-5 lg:grid-cols-2">
              <MiniWindow label="Your window" />
              <MiniWindow label="Their window" />
            </div>

            <p
              data-fade
              className="mt-[18px] flex items-center gap-2.5 text-[12px] text-[var(--color-faint)]"
            >
              <span
                aria-hidden="true"
                className="inline-block h-px w-[18px] bg-[var(--color-rule-strong)]"
              />
              A simulation of the sync loop, not a live connection.
            </p>
          </div>
        </section>

        {/* QUEUE — pinned offline clock */}
        <section
          data-clock-pin
          aria-labelledby="clock-heading"
          className="border-b border-[var(--color-foreground)] bg-[var(--color-background)]"
        >
          <div className="relative mx-auto flex h-[100svh] w-[min(1240px,calc(100%-64px))] flex-col justify-center py-6">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-16">
              <h2
                id="clock-heading"
                data-split
                className="max-w-[16ch] text-[clamp(1.75rem,3.4vw,3rem)] leading-[1.02] font-bold tracking-[-0.04em] text-balance"
              >
                The queue holds what the network drops.
              </h2>
              <div className="flex items-end gap-4">
                <p className="max-w-[46ch] text-[13px] leading-[1.5] tracking-[-0.012em] text-[var(--color-muted)] sm:text-[15px]">
                  Edits queue in the browser while the connection is gone. When
                  it returns, the queue drains in order and the server sees each
                  edit once.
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
                data-clock
                aria-live="polite"
                className="font-mono text-[clamp(1.5rem,3vw,2.25rem)] leading-none font-medium tracking-[-0.02em] text-[var(--color-foreground)] [font-variant-numeric:tabular-nums]"
              >
                <span className="motion-reduce:hidden">00:00</span>
                <span className="hidden motion-reduce:inline">00:00 → 01:00</span>
              </p>
            </div>

            <div
              data-queue-steps
              className="mt-6 grid grid-cols-2 border-t border-[var(--color-rule)] lg:grid-cols-4"
            >
              {QUEUE_STEPS.map((step, index) => (
                <div
                  key={step.clock + step.title}
                  data-step
                  className={`py-4 pr-4 sm:py-[22px] sm:pr-6 ${
                    index < QUEUE_STEPS.length - 1
                      ? "border-b border-r border-[var(--color-rule)] lg:border-b-0"
                      : "border-b border-[var(--color-rule)] lg:border-b-0"
                  }`}
                >
                  <span
                    data-step-time
                    className="block font-mono text-[11px] text-[var(--color-primary)] [font-variant-numeric:tabular-nums] sm:text-[12px]"
                  >
                    {step.clock}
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
                    {/* Inline width keeps the track readable without JS and
                        with reduced motion; the scrub scales it from 0. */}
                    <span
                      data-bar
                      style={{ width: `${step.fill * 100}%` }}
                      className="block h-[3px] origin-left bg-[var(--color-primary)] will-change-transform"
                    />
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* BOARD */}
        <section
          id="board"
          className="scroll-mt-[76px] border-b border-[var(--color-foreground)]"
        >
          <div className="mx-auto w-[min(1240px,calc(100%-64px))] py-[88px]">
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-16">
              <h2
                data-split
                className="max-w-[16ch] text-[clamp(34px,3.4vw,48px)] leading-[1.02] font-bold tracking-[-0.04em] text-balance"
              >
                A card is a small, complete record.
              </h2>
              <p
                data-fade
                className="max-w-[50ch] text-[17px] leading-[1.55] tracking-[-0.012em] text-[var(--color-muted)]"
              >
                The title is the least of it. Every card carries its labels,
                its owner, its date, and the conversation around it.
              </p>
            </div>

            <div className="mt-14 grid items-start gap-[72px] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <div
                data-fade
                className="rounded-[6px] border border-[var(--color-foreground)] bg-[var(--color-background)] p-5 shadow-[10px_10px_0_0_var(--color-wash),10px_10px_0_1px_var(--color-rule)]"
              >
                <div className="mb-2.5 flex flex-wrap gap-1">
                  <span className="inline-flex h-5 items-center rounded-[3px] border border-[var(--color-red-soft)] bg-[var(--color-red-wash)] px-[7px] text-[10px] leading-none font-medium text-[var(--color-primary)]">
                    sync
                  </span>
                  <span className="inline-flex h-5 items-center rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-wash)] px-[7px] text-[10px] leading-none font-medium text-[var(--color-muted)]">
                    backend
                  </span>
                </div>
                <h3 className="max-w-[20ch] text-[22px] leading-[1.2] font-bold tracking-[-0.03em]">
                  Drain the offline queue on reconnect
                </h3>
                <p className="mt-2.5 max-w-[40ch] text-sm leading-[1.5] text-[var(--color-muted)]">
                  Replay queued mutations in order, drop the echoes, and keep
                  the badge truthful while the request is in flight.
                </p>
                <div className="mt-[22px] flex items-center gap-3 border-t border-[var(--color-rule)] pt-3.5 text-[12px] text-[var(--color-muted)]">
                  <span>Assignee</span>
                  <span>Due today</span>
                  <span className="ml-auto">4 comments</span>
                </div>
              </div>

              <div data-fact-list className="border-t border-[var(--color-rule)]">
                {BOARD_FACTS.map((fact) => (
                  <article
                    key={fact.title}
                    data-fact-row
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

        {/* ACCESS */}
        <section
          id="access"
          className="scroll-mt-[76px] border-b border-[var(--color-border)]"
        >
          <div className="mx-auto grid w-[min(1240px,calc(100%-64px))] gap-10 py-[88px] lg:grid-cols-2 lg:gap-14">
            <div>
              <h2
                data-split
                className="max-w-[17ch] text-[clamp(2.25rem,3.4vw,2.875rem)] leading-[1.02] font-bold tracking-[-0.045em] text-balance"
              >
                Access is a database fact.
              </h2>
              <p
                data-fade
                className="mt-5 max-w-[45ch] text-[15px] leading-[1.6] text-[var(--color-muted)]"
              >
                Owners, admins, members, and viewers are enforced by row level
                security in Postgres.
              </p>
            </div>

            <dl data-role-list className="border-t border-[var(--color-border)]">
              {ROLES.map((role) => (
                <div
                  key={role.name}
                  data-role-row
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

        {/* FINALE */}
        <section data-finale className="border-b border-[var(--color-border)]">
          <div className="mx-auto w-[min(1240px,calc(100%-64px))] px-0 py-20 sm:py-24">
            <h2
              data-finale-heading
              className="max-w-[14ch] text-[clamp(2.5rem,4.8vw,4rem)] leading-[0.98] font-bold tracking-[-0.05em] text-balance will-change-transform"
            >
              Put the next card on the board.
            </h2>
            <p
              data-fade
              className="mt-5 max-w-[42ch] text-[15.5px] leading-[1.6] text-[var(--color-muted)]"
            >
              Start with one board. Invite the room when it is ready.
            </p>
            <div data-fade className="mt-7 flex flex-wrap items-center gap-4">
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
        <div className="mx-auto flex w-[min(1240px,calc(100%-64px))] flex-wrap items-baseline gap-x-7 gap-y-3">
          <Link
            href="/prototypes/scroll"
            className={`text-[15px] font-bold tracking-[-0.04em] ${FOCUS_RING}`}
          >
            Teammate<span className="text-[var(--color-primary)]">.</span>
          </Link>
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
