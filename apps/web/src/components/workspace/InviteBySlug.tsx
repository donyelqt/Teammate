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
    <div className="flex flex-col gap-3 rounded-[3px] border border-border/15 bg-surface p-5">
      <label
        className="text-xs font-extrabold uppercase tracking-widest text-surface-foreground"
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
          className="min-w-0 flex-1 rounded-[3px] border border-border bg-background px-3 py-2 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        />
        <button
          type="button"
          onClick={handleCopy}
          aria-live="polite"
          className="rounded-[3px] bg-primary px-4 py-2 text-sm font-extrabold text-primary-foreground transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 motion-reduce:transition-none"
        >
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      <button
        type="button"
        onClick={handleInvite}
        className="self-start rounded text-sm font-bold text-muted underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
      >
        Send invite
      </button>
    </div>
  );
}