import gsap from "gsap";

export function setupSyncAct(
  root: HTMLElement,
  q: <T extends Element>(selector: string) => T[],
): void {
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
}
