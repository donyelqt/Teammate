import gsap from "gsap";

export function setupFinaleParallax(root: HTMLElement): void {
  /*
   * Finale parallax: the closing art drifts slower than the copy
   * as the section passes. Wrapper is pre-scaled 1.15 in markup so
   * the drift never exposes an edge. Text stays stable.
   */
  const finaleArt = root.querySelector<HTMLElement>(
    "[data-finale-parallax]",
  );
  if (finaleArt) {
    gsap.fromTo(
      finaleArt,
      { yPercent: 6 },
      {
        yPercent: -6,
        ease: "none",
        scrollTrigger: {
          trigger: finaleArt.parentElement,
          start: "top bottom",
          end: "bottom top",
          scrub: 1.2,
          invalidateOnRefresh: true,
        },
      },
    );
  }
}
