import {
  isUserId,
  isWorkspaceRole,
  type UserId,
  type WorkspaceRole,
} from "@teammate/shared";

export interface MemberSummary {
  userId: UserId;
  displayName: string;
  email: string;
  role: WorkspaceRole;
}

export interface MemberDirectoryRow {
  user_id: string;
  email: string | null;
  display_name: string | null;
  role: WorkspaceRole;
}

export function toMemberRows(rows: readonly unknown[]): MemberSummary[] {
  const members: MemberSummary[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const userId = r.user_id;
    const role = r.role;
    if (!isUserId(userId)) continue;
    if (!isWorkspaceRole(role)) continue;
    members.push({
      userId,
      displayName: typeof r.display_name === "string" ? r.display_name : "",
      email: typeof r.email === "string" ? r.email : "",
      role,
    });
  }
  return members;
}