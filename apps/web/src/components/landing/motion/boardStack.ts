import gsap from "gsap";

export function setupBoardStack(
  q: <T extends Element>(selector: string) => T[],
): void {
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
}
