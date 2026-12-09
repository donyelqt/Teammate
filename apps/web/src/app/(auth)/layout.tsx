import { Suspense, type CSSProperties, type ReactNode } from "react";

import { HeroFieldFallback } from "@/components/landing/HeroField";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<SignInShell />}>{children}</Suspense>;
}

function SignInShell() {
  return (
    <main
      id="main"
      style={{ colorScheme: "light" }}
      className="grid min-h-[100dvh] grid-cols-1 lg:grid-cols-2"
    >
      <p role="status" className="sr-only">
        Loading
      </p>
      <section
        className="relative flex min-h-[38dvh] flex-col justify-between overflow-hidden p-6 sm:p-8 lg:min-h-0 lg:flex-1 lg:p-10"
        style={
          {
            backgroundColor: "var(--color-primary)",
            "--color-background": "#b3261e",
            "--color-foreground": "#ffffff",
            "--color-primary": "#3d100c",
          } as CSSProperties
        }
      >
        <HeroFieldFallback />
        <div className="relative">
          <p className="text-[15px] font-bold tracking-[-0.02em] text-[#ffffff]">
            Teammate
          </p>
        </div>
        <div className="relative">
          <h1 className="max-w-[13ch] text-[clamp(2rem,7.5vw,4.25rem)] leading-[0.99] font-bold tracking-[-0.05em] text-[#ffffff] text-balance sm:text-[clamp(2.5rem,4.6vw,4.25rem)]">
            Change a card. It is already there.
          </h1>
          <p className="mt-5 hidden max-w-[36ch] text-[15px] leading-[1.55] font-medium text-white/75 sm:block">
            A kanban board for two people editing one card.
          </p>
        </div>
      </section>
      <section
        aria-hidden="true"
        className="flex flex-1 flex-col bg-[#ffffff] px-6 py-10 sm:px-12"
      />
    </main>
  );
}