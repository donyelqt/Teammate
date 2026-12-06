"use client";

import { useCallback, useEffect, useState } from "react";

interface InviteBySlugProps {
  slug: string;
  onInvite: (slug: string) => void;
}

export function InviteBySlug({ slug, onInvite }: InviteBySlugProps) {
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState<string | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const inviteLink = origin ? `${origin}/invite/${slug}` : `/invite/${slug}`;

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(inviteLink).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [inviteLink]);

  const handleInvite = useCallback(() => {
    onInvite(slug);
  }, [slug, onInvite]);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border-2 border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-brutal-sm)]">
      <label
        className="text-xs font-extrabold uppercase tracking-widest text-[var(--color-surface-foreground)]"
        htmlFor="invite-link"
      >
        Invite link
      </label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          id="invite-link"
          type="text"
          readOnly
          value={inviteLink}
          aria-label="Invite link"
          onFocus={(event) => event.target.select()}
          className="min-w-0 flex-1 rounded-xl border-2 border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm font-medium text-[var(--color-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2"
        />
        <button
          type="button"
          onClick={handleCopy}
          aria-live="polite"
          className="rounded-xl border-2 border-[var(--color-border)] bg-[var(--color-primary)] px-4 py-2 text-sm font-extrabold text-[var(--color-primary-foreground)] shadow-[var(--shadow-brutal-sm)] transition-[transform,box-shadow] duration-150 ease-out hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2 motion-reduce:transition-none"
        >
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      <button
        type="button"
        onClick={handleInvite}
        className="self-start text-sm font-bold text-[var(--color-muted)] underline underline-offset-2 hover:text-[var(--color-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2 rounded"
      >
        Send invite
      </button>
    </div>
  );
}