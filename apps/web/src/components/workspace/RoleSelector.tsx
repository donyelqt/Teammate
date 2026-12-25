"use client";

import { useCallback } from "react";

import type { MemberSummary } from "@/lib/workspaces/memberRepository";
import {
  isWorkspaceRole,
  type UserId,
  type WorkspaceId,
  type WorkspaceRole,
} from "@teammate/shared";

interface RoleSelectorProps {
  workspaceId: WorkspaceId;
  members: MemberSummary[];
  currentRole: WorkspaceRole;
  currentUserId: UserId | null;
  onChange: (
    workspaceId: WorkspaceId,
    userId: UserId,
    role: WorkspaceRole,
  ) => void;
}

const ALL_ROLES: readonly WorkspaceRole[] = ["owner", "admin", "member", "viewer"];
const ADMIN_ROLES: readonly WorkspaceRole[] = ["admin", "member", "viewer"];

/**
 * A member's human-facing name. Falls back to the email local-part, then a
 * generic label, so the roster and the role control never expose a bare uuid
 * when display_name is missing (e.g. a seeded account without metadata).
 */
function memberLabel(member: MemberSummary): string {
  if (member.displayName) return member.displayName;
  if (member.email) {
    const local = member.email.split("@")[0];
    if (local) return local;
  }
  return "Member";
}

const ROLE_BADGE: Record<WorkspaceRole, string> = {
  owner: "bg-primary text-primary-foreground",
  admin: "bg-accent text-accent-foreground",
  member: "bg-surface-2 text-surface-foreground",
  viewer: "bg-background text-muted",
};

export function RoleSelector({
  workspaceId,
  members,
  currentRole,
  currentUserId,
  onChange,
}: RoleSelectorProps) {
  const isOwner = currentRole === "owner";
  const isAdmin = currentRole === "admin";
  const canManage = isOwner || isAdmin;
  const selectRoles = isOwner ? ALL_ROLES : ADMIN_ROLES;
  const ownerCount = members.filter((member) => member.role === "owner").length;

  const handleChange = useCallback(
    (userId: UserId, role: WorkspaceRole) => {
      onChange(workspaceId, userId, role);
    },
    [workspaceId, onChange],
  );

  if (!canManage) return null;

  return (
    <section className="rounded-[3px] border border-border/15 bg-surface p-5">
      <h3 className="text-xs font-extrabold uppercase tracking-widest text-[var(--color-surface-foreground)]">
        Members
      </h3>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[28rem] text-sm">
          <caption className="sr-only">Workspace members and their roles</caption>
          <thead>
            <tr className="text-left text-xs font-bold uppercase tracking-widest text-[var(--color-muted)]">
              <th scope="col" className="pb-2">Name</th>
              <th scope="col" className="pb-2">Email</th>
              <th scope="col" className="pb-2">Role</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => {
              const isSelf = member.userId === currentUserId;
              const isOwnerRow = member.role === "owner";
              // Owners can change their own role once another owner exists.
              // Admins cannot touch owner rows or their own row; those render
              // read-only instead of offering a forbidden transition.
              const readOnly =
                (isAdmin && (isSelf || isOwnerRow)) ||
                (isOwner && isSelf && isOwnerRow && ownerCount <= 1);
              return (
                <tr
                  key={member.userId}
                  className="border-t border-border/15 first:border-t-0"
                >
                  <td className="py-3 font-semibold text-foreground">
                    {memberLabel(member)}
                    {isSelf && (
                      <span className="ml-2 text-xs font-bold uppercase tracking-widest text-muted">
                        you
                      </span>
                    )}
                  </td>
                  <td className="py-3 text-muted">
                    {member.email || "—"}
                  </td>
                  <td className="py-3">
                    <span
                      className={`inline-block rounded-[3px] border border-border/20 px-2 py-0.5 text-xs font-extrabold uppercase tracking-widest ${ROLE_BADGE[member.role] ?? ""}`}
                    >
                      {member.role}
                    </span>
                    {readOnly ? (
                      <span className="ml-2 text-xs font-bold uppercase tracking-widest text-muted">
                        {isSelf ? "you" : "read-only"}
                      </span>
                    ) : (
                      <>
                        <label
                          className="sr-only"
                          htmlFor={`role-${member.userId}`}
                        >
                          Role for {memberLabel(member)}
                        </label>
                        <select
                          id={`role-${member.userId}`}
                          aria-label={`Role for ${memberLabel(member)}`}
                          value={member.role}
                          onChange={(e) => {
                            const next = e.target.value;
                            if (isWorkspaceRole(next)) handleChange(member.userId, next);
                          }}
                          className="rounded-[3px] border border-border bg-background px-2 py-1 text-xs font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                        >
                          {selectRoles.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}