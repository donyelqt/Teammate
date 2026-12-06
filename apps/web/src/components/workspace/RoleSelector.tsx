"use client";

import { useCallback } from "react";

interface MemberSummary {
  userId: string;
  displayName: string;
  email: string;
  role: "owner" | "admin" | "member" | "viewer";
}

interface RoleSelectorProps {
  workspaceId: string;
  members: MemberSummary[];
  currentRole: "owner" | "admin" | "member" | "viewer";
  currentUserId: string;
  onChange: (
    workspaceId: string,
    userId: string,
    role: "owner" | "admin" | "member" | "viewer",
  ) => void;
}

const ROLES: readonly ("owner" | "admin" | "member" | "viewer")[] = [
  "owner",
  "admin",
  "member",
  "viewer",
];

const ROLE_BADGE: Record<string, string> = {
  owner: "border-[var(--color-border)] bg-[var(--color-primary)] text-[var(--color-primary-foreground)]",
  admin: "border-[var(--color-border)] bg-[var(--color-accent)] text-[var(--color-accent-foreground)]",
  member: "border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-surface-foreground)]",
  viewer: "border-[var(--color-border)] bg-[var(--color-background)] text-[var(--color-muted)]",
};

export function RoleSelector({
  workspaceId,
  members,
  currentRole,
  currentUserId,
  onChange,
}: RoleSelectorProps) {
  const canManage = currentRole === "owner" || currentRole === "admin";

  const handleChange = useCallback(
    (userId: string, role: "owner" | "admin" | "member" | "viewer") => {
      onChange(workspaceId, userId, role);
    },
    [workspaceId, onChange],
  );

  if (!canManage) return null;

  return (
    <section className="rounded-2xl border-2 border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-brutal-sm)]">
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
              const disabled = !canManage || isSelf;
              return (
                <tr
                  key={member.userId}
                  className="border-t-2 border-[var(--color-border)]"
                >
                  <td className="py-3 font-semibold text-[var(--color-foreground)]">
                    {member.displayName || "—"}
                    {isSelf && (
                      <span className="ml-2 text-xs font-bold uppercase tracking-widest text-[var(--color-muted)]">
                        you
                      </span>
                    )}
                  </td>
                  <td className="py-3 text-[var(--color-muted)]">
                    {member.email || "—"}
                  </td>
                  <td className="py-3">
                    <span
                      className={`mr-2 inline-block rounded-full border-2 px-2 py-0.5 text-xs font-extrabold uppercase tracking-widest ${ROLE_BADGE[member.role] ?? ""}`}
                    >
                      {member.role}
                    </span>
                    <label
                      className="sr-only"
                      htmlFor={`role-${member.userId}`}
                    >
                      Role for {member.displayName || member.userId}
                    </label>
                    <select
                      id={`role-${member.userId}`}
                      aria-label={`Role for ${member.displayName || member.userId}`}
                      value={member.role}
                      disabled={disabled}
                      onChange={(e) =>
                        handleChange(
                          member.userId,
                          e.target.value as "owner" | "admin" | "member" | "viewer",
                        )
                      }
                      className="rounded-lg border-2 border-[var(--color-border)] bg-[var(--color-background)] px-2 py-1 text-xs font-bold text-[var(--color-foreground)] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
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