import { useQuery } from "@tanstack/react-query";
import type { WorkspaceId } from "@teammate/shared";

import { createAuthedApiClient } from "@/lib/api/sessionClient";
import { createBoardRepository, type BoardSummary } from "@/lib/boards/boardRepository";
import { createWorkspaceRepository, type WorkspaceSummary } from "@/lib/workspaces/workspaceRepository";
import { createMemberRepository, type MemberSummary } from "@/lib/workspaces/memberRepository";
import { createClient } from "@/lib/supabase/client";
export const queryKeys = {
  workspaces: ["workspaces"] as const,
  boards: ["boards"] as const,
  members: (workspaceId: string) => ["members", workspaceId] as const,
};

function authedApiClient() {
  return createAuthedApiClient(createClient());
}

export function useWorkspaces() {
  return useQuery<WorkspaceSummary[]>({
    queryKey: queryKeys.workspaces,
    queryFn: async () => {
      const repo = createWorkspaceRepository(authedApiClient());
      return repo.list();
    },
  });
}

export function useBoards() {
  return useQuery<BoardSummary[]>({
    queryKey: queryKeys.boards,
    queryFn: async () => {
      const repo = createBoardRepository(authedApiClient());
      return repo.listAll();
    },
  });
}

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