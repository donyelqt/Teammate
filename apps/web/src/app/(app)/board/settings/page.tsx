"use client";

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

interface SettingsPageProps {
  searchParams: Promise<{ workspaceId?: string }>;
}

export default function SettingsPage({ searchParams }: SettingsPageProps) {
  const resolved = use(searchParams);
  const focus = resolveSettingsFocus(resolved.workspaceId);

  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [slug, setSlug] = useState("");
  const [currentRole, setCurrentRole] = useState<
    "owner" | "admin" | "member" | "viewer"
  >("viewer");
  const [currentUserId, setCurrentUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (focus.kind === "absent") {
      setError("Choose a board to open its workspace settings.");
      setLoading(false);
      return;
    }
    const workspaceId = focus.workspaceId;
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const repo = createMemberRepository(supabase);

        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) throw new Error("Not authenticated");

        const membership = await resolveMembership(workspaceId);

        if (!membership.membership) {
          throw new Error("Not a member of this workspace");
        }

        if (cancelled) return;

        setCurrentRole(membership.membership.role);
        setCurrentUserId(user.id);

        const [membersResult, slugResult] = await Promise.all([
          repo.list(workspaceId),
          supabase
            .from("workspaces")
            .select("slug")
            .eq("id", workspaceId)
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
  }, [focus]);

  const handleRoleChange = async (
    wsId: string,
    userId: string,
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
        className="flex min-h-[100dvh] items-center justify-center bg-[var(--color-background)] px-6"
      >
        <p
          role="status"
          aria-live="polite"
          className="text-sm font-medium text-[var(--color-muted)]"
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
        className="flex min-h-[100dvh] items-center justify-center bg-[var(--color-background)] px-6"
      >
        <p
          role="alert"
          className="max-w-md border-l-2 border-[var(--color-error)] bg-[var(--color-surface)] px-4 py-3 text-sm font-medium text-[var(--color-error)]"
        >
          {error}
        </p>
      </main>
    );
  }

  return (
    <main
      id="main"
      className="mx-auto min-h-[100dvh] max-w-2xl bg-[var(--color-background)] px-6 py-10"
    >
      <h1 className="text-[28px] leading-[1.1] font-bold tracking-[-0.03em] text-[var(--color-foreground)]">
        Workspace settings
      </h1>
      <p className="mt-3 max-w-[52ch] text-[15px] leading-[1.55] text-[var(--color-muted)]">
        Members, roles, and the invite link for this workspace.
      </p>

      <div className="mt-8 flex flex-col gap-6">
        <InviteBySlug slug={slug} onInvite={handleInvite} />

        {currentRole !== "viewer" && focus.kind === "present" && (
          <RoleSelector
            workspaceId={focus.workspaceId}
            members={members}
            currentRole={currentRole}
            currentUserId={currentUserId}
            onChange={handleRoleChange}
          />
        )}
      </div>
    </main>
  );
}