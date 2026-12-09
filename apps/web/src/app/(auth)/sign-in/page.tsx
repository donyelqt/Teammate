"use client";

import { useState, type CSSProperties, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

import { HeroField } from "@/components/landing/HeroField";
import { createClient } from "@/lib/supabase/client";

type Phase =
  | { readonly kind: "email" }
  | { readonly kind: "sent" }
  | { readonly kind: "error"; readonly message: string };

const RED = "#b3261e";

/* The demo account is the user supabase/seed.sql creates locally
   (developer@teammate.local) plus the board it seeds. It exists so a
   visitor can enter the app now, before the OTP email flow is finished
   wiring on their machine. The credentials are the seed's own local-dev
   password; against a project without the seed user the grant simply
   fails with an error state. */
const DEMO_EMAIL = "developer@teammate.local";
const DEMO_PASSWORD = "local-dev-password";
const DEMO_BOARD_ID = "eeeeeeee-9999-9999-9999-999999999999";

/* Flow 2.0 — the landing's WebGL field fills a red brand stage docked
   left; the sign-in panel stays a quiet paper sheet docked right. The
   field's shader reads paper/ink/red from the tokens at canvas scope, so
   on the red ground its contours draw themselves in paper-white. Mobile
   keeps the same composition stacked: red stage on top, form below. The
   landing pins this page's tokens to light values so the split stays a
   deliberate composition in dark mode too. */
export default function SignInPage() {
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") ?? "/";

  const [phase, setPhase] = useState<Phase>({ kind: "email" });
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [demoPending, setDemoPending] = useState(false);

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

    setSentTo(email);
    setPhase({ kind: "sent" });
  }

  async function signInAsDemo() {
    setDemoPending(true);

    const supabase = createClient();

    const { error } = await supabase.auth.signInWithPassword({
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
    });

    if (error) {
      setDemoPending(false);
      setPhase({ kind: "error", message: error.message });
      return;
    }

    const target = nextPath !== "/" ? nextPath : `/board/${DEMO_BOARD_ID}`;
    window.location.assign(target);
  }

  const field =
    "h-11 w-full rounded-[3px] border border-[#e6e2da] bg-[#ffffff] px-3.5 text-[15px] text-[#1a1917] outline-none transition-colors duration-150 ease-out placeholder:text-[#8f8b84] focus-visible:border-[#1a1917] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]";
  const button =
    "inline-flex h-11 w-full items-center justify-center rounded-[3px] bg-[var(--color-primary)] text-[14px] font-semibold tracking-[-0.01em] text-[var(--color-primary-foreground)] transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:translate-y-[1px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] disabled:opacity-60";
  const quiet =
    "inline-flex h-11 w-full items-center justify-center rounded-[3px] border border-[#1a1917]/20 bg-transparent text-[14px] font-semibold text-[#1a1917] transition-colors duration-150 ease-out hover:bg-[#faf9f6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]";

  return (
    <main
      id="main"
      style={{ colorScheme: "light" }}
      className="grid min-h-[100dvh] grid-cols-1 lg:grid-cols-2"
    >
      <section
        className="relative flex min-h-[38dvh] flex-col justify-between overflow-hidden p-6 sm:p-8 lg:min-h-0 lg:flex-1 lg:p-10"
        style={{
          backgroundColor: "var(--color-primary)",
          /* The field's shader reads paper/ink/accent from these tokens at
             canvas scope: paper = the red ground, ink = white contours,
             accent = deep ink for the sparse red beats. */
          "--color-background": RED,
          "--color-foreground": "#ffffff",
          "--color-primary": "#3d100c",
        } as CSSProperties}
      >
        <HeroField />
        <div className="relative">
          <p className="text-[15px] font-bold tracking-[-0.02em] text-[#ffffff]">Teammate</p>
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

      <section className="flex flex-1 flex-col bg-[#ffffff] px-6 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-[400px]">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-medium text-[#6b6862] transition-colors duration-150 ease-out hover:text-[#1a1917] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5" />
              <path d="m12 19-7-7 7-7" />
            </svg>
            Back
          </Link>
        </div>
        <div className="mx-auto flex w-full max-w-[400px] grow flex-col justify-center py-6 lg:py-14">
          <p className="text-[15px] font-bold tracking-[-0.02em] text-[#1a1917] max-lg:block">
            Teammate
          </p>

          {phase.kind === "sent" ? (
            <>
              <h1 className="text-[clamp(1.9rem,3.4vw,2.5rem)] leading-[1.02] font-bold tracking-[-0.04em] text-[#1a1917]">
                Check your email.
              </h1>
              <p className="mt-4 max-w-[38ch] text-[15px] leading-[1.55] text-[#6b6862]">
                The link is waiting at{" "}
                <span className="font-semibold text-[#1a1917]">{sentTo}</span>. It works once and
                expires soon.
              </p>
              <div className="mt-9 border-t border-[#e6e2da] pt-6">
                <button type="button" className={quiet} onClick={() => setPhase({ kind: "email" })}>
                  Use a different email
                </button>
              </div>
            </>
          ) : (
            <>
              <h1 className="text-[clamp(1.9rem,3.4vw,2.5rem)] leading-[1.02] font-bold tracking-[-0.04em] text-[#1a1917]">
                Sign in to Teammate
              </h1>
              <p className="mt-4 max-w-[38ch] text-[15px] leading-[1.55] text-[#6b6862]">
                We email you a link that signs you in. No password to remember.
              </p>

              {linkError ? (
                <p
                  role="alert"
                  aria-live="assertive"
                  className="mt-5 border-l-2 border-[var(--color-error)] bg-[#fbf1ef] px-3.5 py-2.5 text-[13px] leading-[1.5] font-medium text-[var(--color-error)]"
                >
                  That sign-in link did not work. Request a new one.
                </p>
              ) : null}

              {phase.kind === "error" ? (
                <p
                  role="alert"
                  aria-live="assertive"
                  className="mt-5 border-l-2 border-[var(--color-error)] bg-[#fbf1ef] px-3.5 py-2.5 text-[13px] leading-[1.5] font-medium text-[var(--color-error)]"
                >
                  {phase.message}
                </p>
              ) : null}

              <form onSubmit={sendLink} className="mt-9">
                <label
                  htmlFor="email"
                  className="block text-[12px] font-semibold tracking-[0.02em] text-[#8f8b84]"
                >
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
                  className={`mt-2 ${field}`}
                  placeholder="you@work.com"
                />
                <button type="submit" disabled={pending || demoPending} className={`${button} mt-6`}>
                  {pending ? "Sending…" : "Send sign-in link"}
                </button>
              </form>

              <div className="mt-8 border-t border-[#e6e2da] pt-6">
                <p className="text-[12.5px] leading-[1.5] text-[#8f8b84]">
                  Not ready to wire up your inbox? Skip the email entirely.
                </p>
                <button
                  type="button"
                  onClick={signInAsDemo}
                  disabled={pending || demoPending}
                  className={`${quiet} mt-4`}
                >
                  {demoPending ? "Entering demo…" : "Try the demo board"}
                </button>
                <p className="mt-3 text-[12.5px] leading-[1.5] text-[#8f8b84]">
                  Seeded demo account. Lands on the demo board, no real
                  sign-in involved.
                </p>
              </div>

              <p className="mt-6 text-[12.5px] leading-[1.5] text-[#8f8b84]">
                New here? The link creates your workspace on first sign-in.
              </p>
            </>
          )}
        </div>

        <footer className="mx-auto w-full max-w-[400px] text-[12px] text-[#8f8b84]">
          One red. One rule. No password.
        </footer>
      </section>
    </main>
  );
}
