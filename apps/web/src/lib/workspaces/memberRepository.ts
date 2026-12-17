import type { SupabaseClient } from "@supabase/supabase-js";
import type { UserId, WorkspaceId, WorkspaceRole } from "@teammate/shared";

import { toMemberRows, type MemberSummary } from "./memberDirectory";

export type { MemberSummary } from "./memberDirectory";

interface MemberRepository {
  list(workspaceId: WorkspaceId): Promise<MemberSummary[]>;
  updateRole(
    workspaceId: WorkspaceId,
    userId: UserId,
    role: WorkspaceRole,
  ): Promise<void>;
  regenerateSlug(workspaceId: WorkspaceId): Promise<string>;
}

export function createMemberRepository(
  client: SupabaseClient,
): MemberRepository {
  return {
    async list(workspaceId) {
      const { data, error } = await client.rpc("workspace_member_directory", {
        target_workspace: workspaceId,
      });

      if (error) throw new Error(error.message);
      return toMemberRows(data ?? []);
    },

    async updateRole(workspaceId, userId, role) {
      const { error } = await client
        .from("workspace_members")
        .update({ role })
        .eq("workspace_id", workspaceId)
        .eq("user_id", userId);

      if (error) throw new Error(error.message);
    },

    async regenerateSlug(workspaceId) {
      const { data, error } = await client.rpc(
        "generate_workspace_slug",
        { p_workspace_id: workspaceId },
      );

      if (error) throw new Error(error.message);
      if (typeof data !== "string" || data.length === 0) {
        throw new Error("regenerateSlug returned an empty slug");
      }
      return data;
    },
  };
}