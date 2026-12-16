"use client";

import { useEffect, useRef, type ReactNode } from "react";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { setupHeadings } from "./motion/headings";
import { setupFinaleParallax } from "./motion/finaleParallax";
import { setupBoardStack } from "./motion/boardStack";
import { setupClockAct } from "./motion/clockAct";
import { setupSyncAct } from "./motion/syncAct";
import { setupReveals } from "./motion/reveals";
import { setupHeroJourney } from "./motion/heroJourney";

let scrollTriggerRegistered = false;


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

      setupHeroJourney(root);


      /* Section headings: masked word reveal, once. */
      setupHeadings(q);

      setupReveals(q);

      setupSyncAct(root, q);

      setupClockAct(root, q);

      setupBoardStack(q);
      setupFinaleParallax(root);
    }, root);
    ScrollTrigger.refresh();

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
