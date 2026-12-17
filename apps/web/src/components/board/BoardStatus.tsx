import Link from "next/link";

 export function BoardLoading() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center">
      <p className="text-sm font-medium text-muted">
        Loading board…
      </p>
    </div>
  );
}

export function BoardError({
  error,
  onRetry,
}: {
  error: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 px-5">
      <p
        role="alert"
        className="max-w-md border-l-2 border-error bg-surface px-4 py-3 text-sm font-medium text-error"
      >
        {error}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex min-h-11 items-center rounded-[3px] bg-primary px-5 text-sm font-semibold text-primary-foreground transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
      >
        Retry
      </button>
    </div>
  );
}

export function BoardEmpty() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center px-5">
      <p className="text-sm font-medium text-muted">
        No lists yet. Add one to get started.
      </p>
    </div>
  );
}

export function BoardInvalidLink() {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 px-5">
      <p
        role="alert"
        className="max-w-md border-l-2 border-error bg-surface px-4 py-3 text-sm font-medium text-error"
      >
        That board link is not valid.
      </p>
      <Link
        href="/"
        className="text-sm font-semibold text-primary underline underline-offset-2"
      >
        Back to Teammate
      </Link>
    </div>
  );
}
