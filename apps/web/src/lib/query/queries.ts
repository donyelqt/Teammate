import { useQuery } from "@tanstack/react-query";
import type { WorkspaceId } from "@teammate/shared";

import { createAuthedApiClient } from "@/lib/api/sessionClient";
import { createBoardRepository, type BoardSummary } from "@/lib/boards/boardRepository";
import { createWorkspaceRepository, type WorkspaceSummary } from "@/lib/workspaces/workspaceRepository";
import { createMemberRepository, type MemberSummary } from "@/lib/workspaces/memberRepository";
import { createClient } from "@/lib/supabase/client";
/**
 * Query keys. The leading "root" segment lets us invalidate a whole category
 * (e.g. every workspace-owned fetch) with one call.
 */
export const queryKeys = {
  workspaces: ["workspaces"] as const,
  boards: ["boards"] as const,
  members: (workspaceId: string) => ["members", workspaceId] as const,
};

/** Build an authed API client for a query. Kept lazy so queries can retry. */
function authedApiClient() {
  return createAuthedApiClient(createClient());
}

/**
 * Every workspace the caller belongs to. Shared by the switcher and settings so
 * the workspace list is fetched once, not once per consumer.
 */
export function useWorkspaces() {
  return useQuery<WorkspaceSummary[]>({
    queryKey: queryKeys.workspaces,
    queryFn: async () => {
      const repo = createWorkspaceRepository(authedApiClient());
      return repo.list();
    },
  });
}

/** Every board the caller can see (for the switcher). */
export function useBoards() {
  return useQuery<BoardSummary[]>({
    queryKey: queryKeys.boards,
    queryFn: async () => {
      const repo = createBoardRepository(authedApiClient());
      return repo.listAll();
    },
  });
}

/**
 * One workspace's member roster. Keyed by workspaceId so switching workspaces
 * fetches the right roster and never shows the previous one.
 */
export function useMembers(workspaceId: WorkspaceId | null) {
  return useQuery<MemberSummary[]>({
    queryKey: queryKeys.members(workspaceId ?? "none"),
    queryFn: async () => {
      const repo = createMemberRepository(authedApiClient());
      if (!workspaceId) throw new Error("No workspace selected");
      return repo.list(workspaceId);
    },
    enabled: workspaceId !== null,
  });
}