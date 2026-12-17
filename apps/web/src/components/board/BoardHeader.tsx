import Link from "next/link";

import type { BoardId, WorkspaceId } from "@teammate/shared";

export function BoardHeader({
  boardName,
  pending,
  workspaceId,
  boardId,
}: {
  boardName: string;
  pending: boolean;
  workspaceId: WorkspaceId | null;
  boardId: BoardId;
}) {
  return (
    <header className="sticky top-0 z-10 border-b border-border/15 bg-background">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 sm:px-7">
        <h1 className="text-[20px] font-bold tracking-[-0.03em] text-foreground sm:text-[22px]">
          {boardName}
        </h1>
        <p
          role="status"
          className="flex items-center gap-1.5 text-xs font-medium text-muted"
        >
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${pending ? "bg-warning" : "bg-success"}`}
          />
          {pending ? "Saving…" : "Synced"}
        </p>
        <nav aria-label="Board" className="ml-auto flex items-center gap-1">
          {workspaceId ? (
            <>
              <Link
                href={`/board/settings?workspaceId=${workspaceId}&boardId=${boardId}`}
                className="inline-flex min-h-8 items-center rounded-[3px] px-2.5 text-xs font-medium text-muted transition-colors duration-150 ease-out hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
              >
                Members
              </Link>
              <Link
                href={`/board/settings?workspaceId=${workspaceId}&boardId=${boardId}`}
                className="inline-flex min-h-8 items-center rounded-[3px] px-2.5 text-xs font-medium text-muted transition-colors duration-150 ease-out hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
              >
                Settings
              </Link>
            </>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
