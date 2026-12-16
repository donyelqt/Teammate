import gsap from "gsap";

export function setupHeroJourney(root: HTMLElement): void {
  /*
   * Hero board journey (desktop only, about ten seconds of
   * scrolling): the hero pins while its copy exits and the whole
   * board travels to the stage centre, scaled up. Inside it, the
   * red card travels from Now to Done while captions swap. The
   * board then settles as the pin releases into the sync act.
   * Fully scrubbed both ways. Below 1024px the preview already
   * stacks centred, so no pin is created there.
   */
  const heroMm = gsap.matchMedia();
  heroMm.add("(min-width: 1024px)", () => {
    const heroPin = root.querySelector<HTMLElement>("[data-hero-pin]");
    const heroBoard =
      root.querySelector<HTMLElement>("[data-hero-board]");
    if (!heroPin || !heroBoard) return;
    const heroCopy = root.querySelector("[data-hero-copy]");
    const stage1 =
      root.querySelector<HTMLElement>("[data-hero-stage-1]");
    const stage2 =
      root.querySelector<HTMLElement>("[data-hero-stage-2]");
    const heroCard =
      root.querySelector<HTMLElement>("[data-hero-card]");
    const doneSection = heroBoard.querySelectorAll("section")[2];
    const doneCards = doneSection?.querySelectorAll("article");
    const doneTarget = doneCards?.[doneCards.length - 1];
    if (heroCard) {
      const cardParent = heroCard.parentElement;
      if (cardParent) {
        gsap.set(cardParent, { position: "relative", zIndex: 30 });
      }
      gsap.set(heroCard, { position: "relative", zIndex: 31 });
    }
    if (stage1) gsap.set(stage1, { autoAlpha: 0, y: 16 });
    if (stage2) gsap.set(stage2, { autoAlpha: 0, y: 16 });
    const boardDelta = ((): { x: number; y: number } => {
      const sectionRect = heroPin.getBoundingClientRect();
      const boardRect = heroBoard.getBoundingClientRect();
      return {
        x:
          sectionRect.left +
          sectionRect.width / 2 -
          (boardRect.left + boardRect.width / 2),
        y:
          sectionRect.top +
          sectionRect.height / 2 -
          (boardRect.top + boardRect.height / 2),
      };
    })();
    const cardDelta = ((): { x: number; y: number } | null => {
      if (!heroCard || !doneTarget) return null;
      const cardRect = heroCard.getBoundingClientRect();
      const targetRect = doneTarget.getBoundingClientRect();
      return {
        x: targetRect.left + targetRect.width / 2 - (cardRect.left + cardRect.width / 2),
        y: targetRect.top + targetRect.height / 2 - (cardRect.top + cardRect.height / 2),
      };
    })();
    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: heroPin,
        start: "top top",
        end: "+=300%",
        scrub: 1,
        pin: true,
        anticipatePin: 1,
        invalidateOnRefresh: true,
      },
    });
    if (heroCopy) {
      tl.to(heroCopy, { autoAlpha: 0, y: -24, duration: 0.25, ease: "none" }, 0);
    }
    tl.to(
      heroBoard,
      {
        x: boardDelta.x,
        y: boardDelta.y,
        scale: 1.12,
        duration: 0.45,
        ease: "none",
      },
      0.05,
    );
    if (stage1) {
      tl.to(stage1, { autoAlpha: 1, y: 0, duration: 0.2, ease: "none" }, 0.32);
    }
    if (heroCard && cardDelta) {
      tl.to(heroCard, { x: cardDelta.x, y: cardDelta.y, duration: 0.35, ease: "none" }, 0.42);
    }
    if (stage1) {
      tl.to(stage1, { autoAlpha: 0, y: -10, duration: 0.12, ease: "none" }, 0.58);
    }
    if (stage2) {
      tl.to(stage2, { autoAlpha: 1, y: 0, duration: 0.18, ease: "none" }, 0.64);
    }
    tl.to(
      heroBoard,
      {
        scale: 1.06,
        y: boardDelta.y - 18,
        duration: 0.3,
        ease: "none",
      },
      0.72,
    );
    if (stage2) {
      tl.to(stage2, { autoAlpha: 0, y: -10, duration: 0.08, ease: "none" }, 0.94);
    }
  });
}
