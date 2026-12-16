export function CalendarIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-2.5 stroke-current"
      fill="none"
      strokeWidth="1.6"
    >
      <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" />
      <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" />
    </svg>
  );
}

export function CommentIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-2.5 stroke-current"
      fill="none"
      strokeWidth="1.6"
    >
      <path d="M3 3.5h10v9H3z" />
      <path d="M5.5 6.5h5M5.5 9h3" />
    </svg>
  );
}

export function Avatar({
  initials,
  tone = "ink",
  size = "sm",
}: {
  initials: string;
  tone?: "ink" | "light" | "red";
  size?: "xs" | "sm";
}) {
  const tones = {
    ink: "bg-[var(--color-foreground)] text-[var(--color-background)]",
    light:
      "bg-[var(--color-surface-2)] text-[var(--color-foreground)] border-[var(--color-border)]/15",
    red: "bg-[var(--color-primary)] text-[var(--color-primary-foreground)]",
  } as const;
  const sizes = {
    xs: "size-[17px] border-[1.5px] text-[6.5px]",
    sm: "size-5 border-[1.5px] text-[7px]",
  } as const;

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-full border-[var(--color-background)] font-medium ${sizes[size]} ${tones[tone]}`}
    >
      {initials}
    </span>
  );
}

export const PRIMARY_BUTTON =
  "inline-flex min-h-11 items-center justify-center rounded-[4px] bg-[var(--color-primary)] px-5 text-[14px] font-medium tracking-[-0.14px] text-[var(--color-primary-foreground)] transition-opacity duration-150 ease-out hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]";
