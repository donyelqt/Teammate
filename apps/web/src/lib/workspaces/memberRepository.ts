import {
  MemberResponseSchema,
  membersResponseSchema,
  type UserId,
  type WorkspaceId,
  type WorkspaceRole,
} from "@teammate/shared";

import { toMemberRows, type MemberSummary } from "./memberDirectory";
import type { ApiClient } from "@/lib/api/client";

export type { MemberSummary } from "./memberDirectory";

interface MemberRepository {
  list(workspaceId: WorkspaceId): Promise<MemberSummary[]>;
  updateRole(
    workspaceId: WorkspaceId,
    userId: UserId,
    role: WorkspaceRole,
  ): Promise<void>;
}

/**
 * Member roster and role updates over the FastAPI backend. `GET
 * /workspaces/{id}/members` replaces the former `workspace_member_directory`
 * RPC; `PATCH /workspaces/{id}/members/{user_id}` replaces the direct RLS
 * update. (The former `regenerateSlug` RPC does not exist and was dead code;
 * it is gone.)
 */
export function createMemberRepository(api: ApiClient): MemberRepository {
  return {
    async list(workspaceId: WorkspaceId): Promise<MemberSummary[]> {
      const rows = await api.get(
        `/api/v1/workspaces/${workspaceId}/members`,
        membersResponseSchema,
      );
      return toMemberRows(rows);
    },
    async updateRole(
      workspaceId: WorkspaceId,
      userId: UserId,
      role: WorkspaceRole,
    ): Promise<void> {
      await api.patch(
        `/api/v1/workspaces/${workspaceId}/members/${userId}`,
        { role },
        MemberResponseSchema,
      );
    },
  };
}