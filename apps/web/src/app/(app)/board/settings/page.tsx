"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { use } from "react";

import { InviteBySlug } from "@/components/workspace/InviteBySlug";
import { RoleSelector } from "@/components/workspace/RoleSelector";
import { resolveSettingsFocus } from "./settingsFocus";
import {
  createMemberRepository,
  type MemberSummary,
} from "@/lib/workspaces/memberRepository";
import { createClient } from "@/lib/supabase/client";
import { resolveMembership } from "@/lib/auth/workspace";
import {
  isUserId,
  type UserId,
  type WorkspaceId,
} from "@teammate/shared";

interface SettingsPageProps {
  searchParams: Promise<{ workspaceId?: string; boardId?: string }>;
}

const NAV_ITEMS = [
  { label: "Members", href: "#members", description: "People and their roles" },
  { label: "Invite", href: "#invite", description: "The link you share" },
] as const;

export default function SettingsPage({ searchParams }: SettingsPageProps) {
  const resolved = use(searchParams);
  // The focus object is rebuilt each render, so the effect below depends on
  // the workspace id primitive instead of the object. A new identity in the
  // dep array would re-run the effect and refetch on every render.
  const focus = resolveSettingsFocus(resolved.workspaceId);
  const workspaceId = focus.kind === "present" ? focus.workspaceId : null;
  const boardId = resolved.boardId ?? null;
  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [slug, setSlug] = useState("");
  const [currentRole, setCurrentRole] = useState<
    "owner" | "admin" | "member" | "viewer"
  >("viewer");
  const [currentUserId, setCurrentUserId] = useState<UserId | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (workspaceId === null) {
      setError("Choose a board to open its workspace settings.");
      setLoading(false);
      return;
    }
    // Narrowed once here so the closure keeps a non-null workspace id.
    const targetWorkspaceId = workspaceId;
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const repo = createMemberRepository(supabase);

        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) throw new Error("Not authenticated");

        const membership = await resolveMembership(targetWorkspaceId);

        if (!membership.membership) {
          throw new Error("Not a member of this workspace");
        }

        if (cancelled) return;

        setCurrentRole(membership.membership.role);
        // The session user id is a raw string from Supabase. It only becomes
        // a UserId after the guard, so an unexpected value leaves the
        // current user unset rather than widening the type.
        if (isUserId(user.id)) setCurrentUserId(user.id);

        const [membersResult, slugResult] = await Promise.all([
          repo.list(targetWorkspaceId),
          supabase
            .from("workspaces")
            .select("slug")
            .eq("id", targetWorkspaceId)
            .single(),
        ]);

        if (cancelled) return;

        setMembers(membersResult);
        if (slugResult.data?.slug) setSlug(slugResult.data.slug);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
    // Depend on the workspace id primitive, not the focus object: the
    // object is rebuilt each render, and a new identity in the dep array
    // would re-run this effect and refetch on every render.
  }, [workspaceId]);

  const handleRoleChange = async (
    wsId: WorkspaceId,
    userId: UserId,
    role: "owner" | "admin" | "member" | "viewer",
  ) => {
    const supabase = createClient();
    const repo = createMemberRepository(supabase);

    setMembers((prev) =>
      prev.map((m) => (m.userId === userId ? { ...m, role } : m)),
    );

    try {
      await repo.updateRole(wsId, userId, role);
    } catch (err) {
      setMembers((prev) =>
        prev.map((m) => (m.userId === userId ? { ...m, role: m.role } : m)),
      );
      setError(err instanceof Error ? err.message : "Failed to update role");
    }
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