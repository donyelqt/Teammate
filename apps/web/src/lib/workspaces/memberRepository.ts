import { z } from "zod";

import type { UserId, WorkspaceId, WorkspaceRole } from "@teammate/shared";

import { toMemberRows, type MemberSummary } from "./memberDirectory";
import type { ApiClient } from "@/lib/api/client";

export type { MemberSummary } from "./memberDirectory";

const MemberResponseSchema = z.object({
  user_id: z.string(),
  email: z.string().nullable(),
  display_name: z.string().nullable(),
  role: z.string(),
});

const UpdatedMemberSchema = z.object({
  user_id: z.string(),
  role: z.string(),
});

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
        z.array(MemberResponseSchema),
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
        UpdatedMemberSchema,
      );
    },
  };
}