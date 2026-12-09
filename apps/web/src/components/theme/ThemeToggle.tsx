"use client";

import { useEffect, useState } from "react";

export type Theme = "light" | "dark";

/* Must match the cookie the root layout init script reads. */
export const THEME_COOKIE = "teammate-theme";

/* The explicit attribute wins over the OS preference. Anything else
   (unset, or a value the init script would never write) falls back to
   the OS. */
export function resolveTheme(attr: string | null, prefersDark: boolean): Theme {
  if (attr === "dark" || attr === "light") return attr;
  return prefersDark ? "dark" : "light";
}

export function nextTheme(current: Theme): Theme {
  return current === "dark" ? "light" : "dark";
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    setTheme(
      resolveTheme(
        document.documentElement.dataset.theme ?? null,
        window.matchMedia("(prefers-color-scheme: dark)").matches,
      ),
    );
  }, []);

  function toggle() {
    const next = nextTheme(theme);
    setTheme(next);
    document.documentElement.dataset.theme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; SameSite=Lax`;
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={
        theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
      }
      className="grid min-h-9 min-w-9 place-items-center rounded-[6px] text-[var(--color-muted)] transition-colors duration-150 ease-out hover:bg-[var(--color-surface)] hover:text-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
    >
      {theme === "dark" ? (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z" />
        </svg>
      )}
    </button>
  );
}
