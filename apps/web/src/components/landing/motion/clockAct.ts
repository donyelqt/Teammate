import gsap from "gsap";

const CLOCK_LABELS = ["00:00", "00:07", "01:00", "01:00+"] as const;

export function setupClockAct(
  root: HTMLElement,
  q: <T extends Element>(selector: string) => T[],
): void {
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
}
