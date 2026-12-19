import gsap from "gsap";

export function setupBoardStack(
  q: <T extends Element>(selector: string) => T[],
): void {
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
