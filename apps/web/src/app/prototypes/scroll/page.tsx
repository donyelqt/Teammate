import Link from "next/link";

const VARIANTS = [
  {
    href: "/prototypes/scroll/editorial",
    name: "A — Editorial scrub",
    device: "Lenis + GSAP full system. Progress hairline, hero exit scrub, word-stagger headings, scrubbed timeline bars.",
    risk: "Most machinery. Pin-free, so no sticky-header conflict. Watch bundle and anchor jumps.",
  },
  {
    href: "/prototypes/scroll/sticky",
    name: "B — Pinned acts",
    device: "Lenis + GSAP pin. The sync section pins and scrubs the card move. Board facts become a sticky stack.",
    risk: "Pin choreography is the boldest scroll-up/down moment. Test mobile stacking carefully.",
  },
  {
    href: "/prototypes/scroll/quiet",
    name: "C — Quiet cinematic",
    device: "GSAP only, native scroll. Masked line reveals once, one gentle hero parallax. No pin, no hijack.",
    risk: "Safest. Least cinematic ceiling. Proves restraint alone.",
  },
  {
    href: "/prototypes/scroll/clock",
    name: "D — Editorial + offline clock",
    device: "Variant A system, plus the queue section pinned: scroll scrubs 00:00 to 01:00, bars fill step by step, scrolling up rewinds the clock.",
    risk: "One pin only, on the climax section. Header stays outside the pin. Watch mobile fit.",
  },
] as const;

export default function ScrollPrototypesIndex() {
  return (
    <main className="mx-auto w-[min(960px,calc(100%-48px))] py-16">
      <p className="text-[12px] font-bold tracking-[0.14em] text-[var(--color-primary)] uppercase">
        Prototype — cinematic scroll
      </p>
      <h1 className="mt-4 text-[clamp(2rem,4vw,3.25rem)] leading-[1.02] font-bold tracking-[-0.04em]">
        One landing. Three ways to scroll it.
      </h1>
      <p className="mt-4 max-w-[58ch] text-[16px] leading-[1.6] text-[var(--color-muted)]">
        Scroll each variant down and back up. Scrubbed motion must reverse.
        Reveals fire once. Reduced-motion users get a static page. Pick the
        direction, then the winner lands on the real landing page as
        single-file PRs.
      </p>
      <div className="mt-12 border-t border-[var(--color-border)]">
        {VARIANTS.map((v) => (
          <Link
            key={v.href}
            href={v.href}
            className="group grid gap-2 border-b border-[var(--color-border)] py-7 transition-colors duration-150 hover:bg-[var(--color-wash)] sm:grid-cols-[220px_1fr] sm:gap-8"
          >
            <span className="text-[17px] font-bold tracking-[-0.02em] group-hover:text-[var(--color-primary)]">
              {v.name}
            </span>
            <span>
              <span className="block max-w-[62ch] text-[15px] leading-[1.6] text-[var(--color-muted)]">
                {v.device}
              </span>
              <span className="mt-1.5 block text-[13px] text-[var(--color-faint)]">
                {v.risk}
              </span>
            </span>
          </Link>
        ))}
      </div>
    </main>
  );
}
