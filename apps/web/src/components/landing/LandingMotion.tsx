"use client";

import { useEffect, useRef, type ReactNode } from "react";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

let scrollTriggerRegistered = false;

/**
 * Split a heading into masked words in place. The heading keeps an
 * aria-label so assistive tech reads the sentence, not the fragments.
 * Plain inline-block masks only — if this never runs, the heading is
 * untouched and fully visible.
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

const CLOCK_LABELS = ["00:00", "00:07", "01:00", "01:00+"] as const;

export function LandingMotion({ children }: { children: ReactNode }) {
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

    const q = <T extends Element>(selector: string): T[] =>
      Array.from(root.querySelectorAll<T>(selector));


    /*
     * Header chrome: hide while travelling down, reveal on the way
     * back up, hide again on the next down-wave. Direction travel is
     * accumulated with hysteresis (56px down, 12px up) so trackpad
     * jitter and momentum wiggle never flap it. Near the top the
     * header always rests visible. Focus inside the header forces it
     * visible so keyboard users never tab into hidden chrome.
     * Reduced motion returned before setup, so it never hides there.
     */
    const siteHeader = root.querySelector<HTMLElement>("[data-site-header]");
    if (siteHeader) {
      let headerHidden = false;
      let lastScrollY = lenis.scroll;
      let travel = 0;
      const setHeaderHidden = (next: boolean): void => {
        if (headerHidden === next) return;
        headerHidden = next;
        gsap.to(siteHeader, {
          yPercent: next ? -100 : 0,
          duration: 0.45,
          ease: "power3.out",
          overwrite: "auto",
        });
      };
      lenis.on("scroll", (event: { scroll: number }) => {
        const y = event.scroll;
        const delta = y - lastScrollY;
        lastScrollY = y;
        if (y < 96) {
          travel = 0;
          setHeaderHidden(false);
          return;
        }
        travel = Math.sign(delta) !== Math.sign(travel) ? delta : travel + delta;
        if (travel > 56) setHeaderHidden(true);
        else if (travel < -12) setHeaderHidden(false);
      });
      siteHeader.addEventListener("focusin", () => {
        travel = 0;
        setHeaderHidden(false);
      });
    }
    const ctx = gsap.context(() => {
      /* Whole-page progress hairline (decorative). */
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

      /* Section headings: masked word reveal, once. */
      q<HTMLElement>("[data-motion-heading]").forEach((heading) => {
        const words = splitWords(heading);
        if (words.length === 0) return;
        gsap.fromTo(
          words,
          { yPercent: 110 },
          {
            yPercent: 0,
            duration: 1,
            ease: "power4.out",
            stagger: 0.055,
            scrollTrigger: { trigger: heading, start: "top 84%", once: true },
          },
        );
      });

      /* Supporting blocks: fade-up, once. */
      q("[data-reveal]").forEach((el) => {
        gsap.fromTo(
          el,
          { y: 28, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.9,
            ease: "power3.out",
            delay: Number(el.getAttribute("data-reveal-delay") ?? 0),
            scrollTrigger: { trigger: el, start: "top 86%", once: true },
          },
        );
      });

      /*
       * Sync act: pinned while scroll scrubs the shared card out of In
       * progress and into Done in both windows at once, with numbered
       * captions crossfading in the left column. Fully reversible.
       */
      const syncPinEl = root.querySelector<HTMLElement>("[data-sync-pin]");
      if (syncPinEl) {
        const caps = q<HTMLElement>("[data-sync-caption]");
        const fromCards = q<HTMLElement>("[data-sync-card-from]");
        const toCards = q<HTMLElement>("[data-sync-card-to]");
        const cap0 = caps[0];
        const cap1 = caps[1];
        const cap2 = caps[2];
        if (cap0 && cap1 && cap2 && fromCards.length > 0 && toCards.length > 0) {
          gsap.set([cap1, cap2], { autoAlpha: 0, y: 16 });
          gsap.set(toCards, { autoAlpha: 0, y: 20 });
          gsap
            .timeline({
              scrollTrigger: {
                trigger: syncPinEl,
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
            .to(fromCards, { autoAlpha: 0, y: 28, duration: 1.2, ease: "none" }, 1.0)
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

      /*
       * Offline clock: pinned while progress scrubs through the outage.
       * Each beat fills its bar to the step width, tints its timestamp,
       * and dims the other steps. Scrolling up rewinds the clock.
       */
      const clockPin = root.querySelector("[data-clock-pin]");
      const clockSteps = q("[data-clock-step]");
      const clockBars = q("[data-clock-bar]");
      const clockTimes = q("[data-clock-time]");
      const clockLabel = root.querySelector("[data-clock-label]");
      if (clockPin && clockSteps.length === CLOCK_LABELS.length) {
        let labelIndex = -1;
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: clockPin,
            start: "top top",
            end: "+=200%",
            scrub: 1,
            pin: true,
            anticipatePin: 1,
            onUpdate: (self) => {
              if (!clockLabel) return;
              const total = CLOCK_LABELS.length;
              const index = Math.min(
                total - 1,
                Math.max(0, Math.floor(self.progress * total)),
              );
              if (index === labelIndex) return;
              labelIndex = index;
              clockLabel.textContent = CLOCK_LABELS[index] ?? "00:00";
            },
          },
        });
        clockSteps.forEach((step, index) => {
          const bar = clockBars[index];
          const time = clockTimes[index];
          const at = index;
          tl.to(clockSteps, { opacity: 0.35, duration: 0.3, ease: "none" }, at);
          tl.to(step, { opacity: 1, duration: 0.3, ease: "none" }, at);
          if (bar) {
            tl.fromTo(
              bar,
              { scaleX: 0 },
              {
                scaleX: 1,
                transformOrigin: "left center",
                duration: 0.6,
                ease: "none",
              },
              at,
            );
          }
          if (time) {
            tl.to(time, { color: "#b3261e", duration: 0.3, ease: "none" }, at);
          }
        });
      }

      /*
       * Board facts: sticky panels already stack via CSS. As each next
       * panel arrives, the covered panel scales down and dims.
       */
      const panels = q("[data-board-panel]");
      panels.forEach((panel, index) => {
        if (index === 0) return;
        const previous = panels[index - 1];
        if (!previous) return;
        gsap.to(previous, {
          scale: 0.96,
          opacity: 0.55,
          ease: "none",
          scrollTrigger: {
            trigger: panel,
            start: "top 75%",
            end: "top 25%",
            scrub: 1,
          },
        });
      });
    }, root);

    const onLoad = (): void => {
      ScrollTrigger.refresh();
    };
    window.addEventListener("load", onLoad);

    return () => {
      window.removeEventListener("load", onLoad);
      ctx.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, []);

  return (
    <div ref={rootRef}>
      <div
        aria-hidden="true"
        data-progress
        className="fixed inset-x-0 top-0 z-50 h-[2px] origin-left scale-x-0 bg-[var(--color-primary)]"
      />
      {children}
    </div>
  );
}
