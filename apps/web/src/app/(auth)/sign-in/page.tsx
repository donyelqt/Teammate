"use client";

import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";

import { createClient } from "@/lib/supabase/client";

type Phase =
  | { readonly kind: "email" }
  | { readonly kind: "sent" }
  | { readonly kind: "error"; readonly message: string };

const CARD =
  "w-full max-w-md rounded-2xl border-2 border-[var(--color-border)] bg-[var(--color-surface)] p-8 shadow-[var(--shadow-brutal)]";

const HEADING =
  "text-3xl font-extrabold leading-tight tracking-tight text-[var(--color-surface-foreground)]";

const BODY = "mt-3 text-base font-medium text-[var(--color-muted)]";

const ALERT =
  "mt-5 rounded-xl border-2 border-[var(--color-border)] bg-[var(--color-surface-2)] px-4 py-3 text-sm font-bold text-[var(--color-error)]";

const LABEL =
  "text-sm font-extrabold uppercase tracking-widest text-[var(--color-surface-foreground)]";

const INPUT =
  "rounded-xl border-2 border-[var(--color-border)] bg-[var(--color-background)] px-4 py-3 text-base font-medium text-[var(--color-foreground)] outline-none transition-shadow duration-150 ease-out focus-visible:shadow-[var(--shadow-brutal-sm)] focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2";

const PRIMARY =
  "inline-flex items-center justify-center rounded-xl border-2 border-[var(--color-border)] bg-[var(--color-primary)] px-6 py-3 text-sm font-extrabold text-[var(--color-primary-foreground)] shadow-[var(--shadow-brutal)] transition-[transform,box-shadow] duration-150 ease-out hover:-translate-y-0.5 hover:shadow-[var(--shadow-brutal-sm)] active:translate-y-0.5 active:shadow-none disabled:opacity-60 motion-reduce:transition-none";

const SECONDARY =
  "inline-flex items-center justify-center rounded-xl border-2 border-[var(--color-border)] bg-[var(--color-background)] px-6 py-3 text-sm font-extrabold text-[var(--color-foreground)] shadow-[var(--shadow-brutal-sm)] transition-[transform,box-shadow] duration-150 ease-out hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none";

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
      <main id="main" className="flex min-h-[100dvh] items-center justify-center bg-[var(--color-background)] px-6 py-16">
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
    <main id="main" className="flex min-h-[100dvh] items-center justify-center bg-[var(--color-background)] px-6 py-16">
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

        <form onSubmit={sendLink} className="mt-8 grid gap-3">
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
            className={`${PRIMARY} mt-3`}
          >
            {pending ? "Sending…" : "Send sign-in link"}
          </button>
        </form>
      </div>
    </main>
  );
}