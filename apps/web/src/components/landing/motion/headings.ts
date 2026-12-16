import gsap from "gsap";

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

export function setupHeadings(
  q: <T extends Element>(selector: string) => T[],
): void {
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
}
