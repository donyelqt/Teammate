"use client";

import Link from "next/link";
import { useEffect, use, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { InviteBySlug } from "@/components/workspace/InviteBySlug";
import { RoleSelector } from "@/components/workspace/RoleSelector";
import { resolveSettingsFocus } from "./settingsFocus";
import { useMembers, useWorkspaces, queryKeys } from "@/lib/query/queries";
import { createMemberRepository } from "@/lib/workspaces/memberRepository";
import { createAuthedApiClient } from "@/lib/api/sessionClient";
import { createClient } from "@/lib/supabase/client";
import { resolveJwtUserId } from "@/lib/auth/jwtIdentity";
import { isUserId, type UserId, type WorkspaceId } from "@teammate/shared";
import type { MemberSummary } from "@/lib/workspaces/memberRepository";

interface SettingsPageProps {
  searchParams: Promise<{ workspaceId?: string; boardId?: string }>;
}

const NAV_ITEMS = [
  { label: "Members", href: "#members", description: "People and their roles" },
  { label: "Invite", href: "#invite", description: "The link you share" },
] as const;

export default function SettingsPage({ searchParams }: SettingsPageProps) {
  const resolved = use(searchParams);
  const focus = resolveSettingsFocus(resolved.workspaceId);
  const workspaceId = focus.kind === "present" ? focus.workspaceId : null;
  const boardId = resolved.boardId ?? null;
  const queryClient = useQueryClient();
  const {
    data: workspaces = [],
    error: workspacesError,
    isPending: workspacesPending,
  } = useWorkspaces();
  const {
    data: members = [],
    error: membersError,
    isPending: membersPending,
  } = useMembers(workspaceId);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<UserId | null>(null);

  // The workspace's slug/role come from the shared workspace list, so settings
  // no longer fetches the full list just to find one entry.
  const workspace = workspaces.find((item) => item.id === workspaceId) ?? null;
  const slug = workspace?.slug ?? "";
  const currentRole = workspace?.role ?? "viewer";

  // Resolve the current user's id from the session once.
  useEffect(() => {
    let cancelled = false;
    void createClient()
      .auth.getSession()
      .then(({ data }) => {
        if (cancelled) return;
        const token = data.session?.access_token;
        const sub = token ? resolveJwtUserId(token) : null;
        if (isUserId(sub ?? "")) setCurrentUserId(sub);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loading =
    workspaceId !== null &&
    workspacesError === null &&
    (workspacesPending || (workspace !== null && membersPending));
  const error =
    workspaceId === null
      ? "Choose a board to open its workspace settings."
      : workspacesError !== null
        ? workspacesError instanceof Error
          ? workspacesError.message
          : "Failed to load workspace"
        : !workspacesPending && workspace === null
          ? "Not a member of this workspace"
          : membersError !== null
            ? membersError instanceof Error
              ? membersError.message
              : "Failed to load workspace"
            : null;

  const updateRole = useMutation({
    mutationFn: async ({
      workspaceId: wsId,
      userId,
      role,
    }: {
      workspaceId: WorkspaceId;
      userId: UserId;
      role: "owner" | "admin" | "member" | "viewer";
    }) => {
      const supabase = createClient();
      const repo = createMemberRepository(createAuthedApiClient(supabase));
      await repo.updateRole(wsId, userId, role);
    },
    onMutate: async ({ workspaceId: wsId, userId, role }) => {
      setRoleError(null);
      // Optimistic update on the cached members list.
      await queryClient.cancelQueries({ queryKey: queryKeys.members(wsId) });
      const previous = queryClient.getQueryData<MemberSummary[]>(
        queryKeys.members(wsId),
      );
      queryClient.setQueryData<MemberSummary[]>(queryKeys.members(wsId), (old) =>
        old?.map((m) => (m.userId === userId ? { ...m, role } : m)),
      );
      return { previous };
    },
    onError: (err, vars, onMutateResult) => {
      if (onMutateResult?.previous) {
        queryClient.setQueryData(queryKeys.members(vars.workspaceId), onMutateResult.previous);
      }
      setRoleError(
        err instanceof Error ? err.message : "Failed to update role",
      );
    },
    onSettled: (_data, _error, vars) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.members(vars.workspaceId) });
    },
  });

  const handleRoleChange = (
    wsId: WorkspaceId,
    userId: UserId,
    role: "owner" | "admin" | "member" | "viewer",
  ) => {
    updateRole.mutate({ workspaceId: wsId, userId, role });
  };

  const handleInvite = async () => {
    if (!slug) return;
    const link = `${window.location.origin}/invite/${slug}`;
    await navigator.clipboard.writeText(link);
  };

  if (loading) {
    return (
      <main
        id="main"
        className="flex min-h-[100dvh] items-center justify-center bg-background px-6"
      >
        <p
          role="status"
          aria-live="polite"
          className="text-sm font-medium text-muted"
        >
          Loading settings…
        </p>
      </main>
    );
  }

  if (error) {
    return (
      <main
        id="main"
        className="flex min-h-[100dvh] items-center justify-center bg-background px-6"
      >
        <p
          role="alert"
          className="max-w-md border-l-2 border-error bg-surface px-4 py-3 text-sm font-medium text-error"
        >
          {error}
        </p>
      </main>
    );
  }

  return (
    <main id="main" className="min-h-[100dvh] bg-background">
      <div className="mx-auto w-full max-w-[980px] px-5 py-10 sm:px-8 sm:py-14">
        <header className="border-b border-border/15 pb-6">
          <Link
            href={boardId ? `/board/${boardId}` : "/board/settings"}
            className="inline-flex min-h-9 items-center rounded-[3px] px-2.5 text-xs font-medium text-muted transition-colors duration-150 ease-out hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
          >
            ← Back to board
          </Link>
          <h1 className="mt-4 text-[clamp(24px,3vw,32px)] font-bold leading-[1.1] tracking-[-0.03em] text-foreground">
            Workspace settings
          </h1>
          <p className="mt-2 max-w-[58ch] text-[15px] leading-[1.55] text-muted">
            Members, roles, and the invite link for this workspace.
          </p>
        </header>

        <div className="mt-8 flex flex-col gap-8 sm:flex-row sm:gap-10">
          <nav aria-label="Settings sections" className="sm:w-[180px] sm:shrink-0">
            <ul className="flex gap-1 overflow-x-auto sm:flex-col sm:overflow-visible">
              {NAV_ITEMS.map((item) => (
                <li key={item.href} className="shrink-0">
                  <a
                    href={item.href}
                    className="block rounded-[3px] px-2.5 py-2 text-xs font-medium text-muted transition-colors duration-150 ease-out hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                  >
                    {item.label}
                    <span className="mt-0.5 block text-[11px] leading-[1.4] text-faint">
                      {item.description}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex min-w-0 flex-1 flex-col gap-8">
            <section
              id="members"
              aria-labelledby="members-heading"
              className="scroll-mt-24"
            >
              <h2
                id="members-heading"
                className="text-xs font-extrabold uppercase tracking-widest text-foreground"
              >
                Members
              </h2>
              <p className="mt-2 max-w-[52ch] text-sm leading-[1.5] text-muted">
                Who can see this board. Changing a role takes effect on the
                next request.
              </p>
              <div className="mt-4">
                {roleError !== null && (
                  <p
                    role="alert"
                    className="mb-3 border-l-2 border-error bg-surface px-4 py-3 text-sm font-medium text-error"
                  >
                    {roleError}
                  </p>
                )}
                {currentRole !== "viewer" && workspaceId !== null ? (
                  <RoleSelector
                    workspaceId={workspaceId}
                    members={members}
                    currentRole={currentRole}
                    currentUserId={currentUserId}
                    onChange={handleRoleChange}
                  />
                ) : (
                  <p className="rounded-[3px] border border-border/15 bg-surface px-4 py-4 text-sm text-muted">
                    You have the viewer role, so you cannot change member
                    roles.
                  </p>
                )}
              </div>
            </section>

            <section
              id="invite"
              aria-labelledby="invite-heading"
              className="scroll-mt-24"
            >
              <h2
                id="invite-heading"
                className="text-xs font-extrabold uppercase tracking-widest text-foreground"
              >
                Invite
              </h2>
              <p className="mt-2 max-w-[52ch] text-sm leading-[1.5] text-muted">
                Share this link to bring someone into the workspace.
              </p>
              <div className="mt-4">
                <InviteBySlug slug={slug} onInvite={handleInvite} />
              </div>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}