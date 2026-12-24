"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import type { WorkspaceId } from "@teammate/shared";

import { WorkspaceSwitcher } from "@/components/workspace/Switcher";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { createWorkspaceRepository } from "@/lib/workspaces/workspaceRepository";
import { createBoardRepository, type BoardSummary } from "@/lib/boards/boardRepository";
import { createAuthedApiClient } from "@/lib/api/sessionClient";
import { createClient } from "@/lib/supabase/client";
import type { WorkspaceSummary } from "@/lib/workspaces/workspaceRepository";

function initialsFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "";
  const parts = local.split(/[^a-zA-Z]+/).filter(Boolean);
  const letters =
    parts.length > 1
      ? `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`
      : local.slice(0, 2);
  return (letters || "?").toUpperCase();
}

export default function WorkspaceSwitcherClient() {
  const pathname = usePathname();
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [currentWorkspaceId, setCurrentWorkspaceId] = useState<WorkspaceId | null>(
    null,
  );
  const [allBoards, setAllBoards] = useState<readonly BoardSummary[]>([]);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    const api = createAuthedApiClient(supabase);
    const workspaceRepository = createWorkspaceRepository(api);
    const boardRepository = createBoardRepository(api);

    void supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) setUserEmail(data.session?.user?.email ?? null);
    });
    void workspaceRepository
      .list()
      .then((list) => {
        if (cancelled) return;
        setWorkspaces(list);
        const first = list[0];
        if (first) setCurrentWorkspaceId(first.id);
      })
      .catch(() => {});
    void boardRepository
      .listAll()
      .then((list) => {
        if (!cancelled) setAllBoards(list);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const boards = useMemo(
    () =>
      currentWorkspaceId === null
        ? []
        : allBoards.filter((board) => board.workspaceId === currentWorkspaceId),
    [allBoards, currentWorkspaceId],
  );

  function handleSelect(workspaceId: WorkspaceId) {
    setCurrentWorkspaceId(workspaceId);
  }

  function handleCreate(name: string, slug: string) {
    const repository = createWorkspaceRepository(createAuthedApiClient(createClient()));
    setCreateError(null);
    repository
      .create(name, slug)
      .then((created) => {
        setWorkspaces((prev) => [...prev, created]);
        setCurrentWorkspaceId(created.id);
      })
      .catch((err: unknown) => {
        setCreateError(
          err instanceof Error ? err.message : "Could not create the workspace.",
        );
      });
  }

  async function handleSignOut() {
    setSigningOut(true);
    await createClient().auth.signOut();
    window.location.assign("/sign-in");
  }

  return (
    <aside
      aria-label="Workspace"
      className="sticky top-0 z-40 flex h-[100dvh] w-16 shrink-0 flex-col items-center gap-2 self-start border-r border-[var(--color-border)]/15 bg-[var(--color-surface-2)] px-2 py-4 max-sm:h-auto max-sm:w-full max-sm:flex-row max-sm:border-r-0 max-sm:border-b max-sm:py-2"
    >
      <p className="text-[15px] font-bold tracking-[-0.02em] text-[var(--color-foreground)]">
        T<span className="text-[var(--color-primary)]">.</span>
      </p>

      <span className="my-1 h-px w-8 bg-[var(--color-border)]/15 max-sm:hidden" aria-hidden="true" />

      <WorkspaceSwitcher
        workspaces={workspaces}
        currentWorkspaceId={currentWorkspaceId}
        onSelect={handleSelect}
        onCreate={handleCreate}
      />

      {createError !== null && (
        <p
          role="alert"
          className="max-w-[12rem] rounded-[3px] border-l-2 border-[var(--color-error)] bg-[var(--color-surface)] px-2 py-1 text-[11px] font-medium text-[var(--color-error)] max-sm:max-w-none"
        >
          {createError}
        </p>
      )}

      {boards.length > 0 ? (
        <>
          <span className="my-1 h-px w-8 bg-[var(--color-border)]/15 max-sm:hidden" aria-hidden="true" />
          <nav aria-label="Boards" className="flex min-h-0 max-h-[42dvh] flex-col items-center gap-1.5 overflow-y-auto max-sm:hidden">
            {boards.map((board) => {
              const active = pathname === `/board/${board.id}`;
              return (
                <Link
                  key={board.id}
                  href={`/board/${board.id}`}
                  aria-label={board.name}
                  aria-current={active ? "page" : undefined}
                  title={board.name}
                  className={`grid size-10 place-items-center rounded-[6px] text-[12px] font-bold transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] ${
                    active
                      ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)]"
                      : "text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-foreground)]"
                  }`}>
                  {board.name.slice(0, 1).toUpperCase()}
                </Link>
              );
            })}
          </nav>
        </>
      ) : null}

      <div className="mt-auto flex flex-col items-center gap-2 max-sm:ml-auto max-sm:mt-0 max-sm:flex-row">
        <ThemeToggle />
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          aria-label="Sign out"
          title={userEmail ?? "Sign out"}
          className="grid min-h-9 min-w-9 place-items-center rounded-[6px] text-[var(--color-muted)] transition-[background-color,color,transform] duration-150 ease-out hover:bg-[var(--color-surface)] hover:text-[var(--color-foreground)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] disabled:opacity-60"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <path d="M16 17l5-5-5-5" />
            <path d="M21 12H9" />
          </svg>
        </button>
        <span
          className="grid size-9 place-items-center rounded-full bg-[var(--color-primary)] text-[11px] font-bold text-[var(--color-primary-foreground)]"
          aria-label={userEmail ?? "Signed in"}
          title={userEmail ?? undefined}
        >
          {userEmail ? initialsFromEmail(userEmail) : "?"}
        </span>
      </div>
    </aside>
  );
}
