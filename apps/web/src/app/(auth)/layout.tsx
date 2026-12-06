import { Suspense, type ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <main
          id="main"
          className="flex min-h-[100dvh] items-center justify-center bg-[var(--color-background)] px-6"
        >
          <p
            role="status"
            aria-live="polite"
            className="text-sm font-extrabold uppercase tracking-widest text-[var(--color-muted)]"
          >
            Loading
          </p>
        </main>
      }
    >
      {children}
    </Suspense>
  );
}