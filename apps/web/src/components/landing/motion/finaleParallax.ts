import gsap from "gsap";

export function setupFinaleParallax(root: HTMLElement): void {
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
