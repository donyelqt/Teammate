import gsap from "gsap";

export function setupReveals(
  q: <T extends Element>(selector: string) => T[],
): void {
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
}
