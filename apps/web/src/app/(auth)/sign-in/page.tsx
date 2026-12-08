"use client";

import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";

import { createClient } from "@/lib/supabase/client";

type Phase =
  | { readonly kind: "email" }
  | { readonly kind: "sent" }
  | { readonly kind: "error"; readonly message: string };

const CARD =
  "w-full max-w-[400px] rounded-[6px] border border-[var(--color-border)]/15 bg-[var(--color-surface)] p-6 sm:p-8";

const HEADING =
  "text-[clamp(1.75rem,3vw,2.25rem)] leading-[1.1] font-bold tracking-[-0.03em] text-[var(--color-surface-foreground)]";

const BODY =
  "mt-3 text-[15px] leading-[1.55] tracking-[-0.012em] text-[var(--color-muted)]";

const ALERT =
  "mt-5 flex items-baseline gap-2 rounded-[3px] border border-[var(--color-primary)]/20 bg-[var(--color-primary)]/5 px-3 py-2 text-[13px] leading-[1.5] font-medium text-[var(--color-error)]";

const LABEL =
  "text-[13px] font-medium text-[var(--color-surface-foreground)]";

const INPUT =
  "mt-2 w-full rounded-[4px] border border-[var(--color-border)]/15 bg-[var(--color-background)] px-3 py-2.5 text-[15px] text-[var(--color-foreground)] outline-none transition-colors duration-150 ease-out placeholder:text-[var(--color-muted)] focus-visible:border-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]";

const PRIMARY =
  "inline-flex min-h-11 items-center justify-center rounded-[4px] bg-[var(--color-primary)] px-5 text-[14px] font-medium tracking-[-0.14px] text-[var(--color-primary-foreground)] transition-opacity duration-150 ease-out hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] disabled:opacity-60";

const SECONDARY =
  "inline-flex min-h-11 items-center justify-center rounded-[4px] border border-[var(--color-border)]/15 bg-[var(--color-background)] px-5 text-[14px] font-medium tracking-[-0.14px] text-[var(--color-foreground)] transition-colors duration-150 ease-out hover:border-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]";

export default function SignInPage() {
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") ?? "/";

  const [phase, setPhase] = useState<Phase>({ kind: "email" });
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);

  const linkError = searchParams.get("error");

  async function sendLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);

    const supabase = createClient();

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        shouldCreateUser: true,
      },
    });

    setPending(false);

    if (error) {
      setPhase({ kind: "error", message: error.message });
      return;
    }

    setPhase({ kind: "sent" });
  }

  if (phase.kind === "sent") {
    return (
      <main id="main" className="flex min-h-[100dvh] items-center justify-center bg-[var(--color-background)] px-5 py-16 sm:px-8">
        <div className={CARD}>
          <h1 className={HEADING}>Check your email</h1>
          <p className={BODY}>
            We sent a sign-in link to {email}. It can be used once and expires
            shortly.
          </p>
          <button
            type="button"
            onClick={() => setPhase({ kind: "email" })}
            className={`${SECONDARY} mt-8`}
          >
            Use a different email
          </button>
        </div>
      </main>
    );
  }

  return (
    <main id="main" className="flex min-h-[100dvh] items-center justify-center bg-[var(--color-background)] px-5 py-16 sm:px-8">
      <div className={CARD}>
        <h1 className={HEADING}>Sign in to Teammate</h1>
        <p className={BODY}>We email you a link that signs you in.</p>

        {linkError && (
          <p role="alert" aria-live="assertive" className={ALERT}>
            That sign-in link did not work. Request a new one.
          </p>
        )}

        {phase.kind === "error" && (
          <p role="alert" aria-live="assertive" className={ALERT}>
            {phase.message}
          </p>
        )}

        <form onSubmit={sendLink} className="mt-7">
          <label htmlFor="email" className={LABEL}>
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            autoFocus
            spellCheck={false}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={INPUT}
          />
          <button
            type="submit"
            disabled={pending}
            className={`${PRIMARY} mt-5 w-full sm:w-auto`}
          >
            {pending ? "Sending…" : "Send sign-in link"}
          </button>
        </form>
      </div>
    </main>
  );
}