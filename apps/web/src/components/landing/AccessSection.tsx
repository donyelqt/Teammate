const ROLES = [
  {
    name: "Owner",
    detail:
      "Manage members and workspace settings, write boards, and delete the workspace.",
  },
  {
    name: "Admin",
    detail: "Manage members and workspace settings, and write boards.",
  },
  {
    name: "Member",
    detail: "Create and edit boards, lists, cards, and comments.",
  },
  {
    name: "Viewer",
    detail: "Read the board. No writes, no exceptions in the client.",
  },
] as const;




export function AccessSection() {
  return (
    <section id="access" className="border-b border-[var(--color-border)]">
      <div className="mx-auto grid w-full max-w-[1240px] gap-10 px-5 py-14 sm:px-8 sm:py-16 lg:grid-cols-2 lg:gap-14">
        <div>
          <h2 data-motion-heading className="max-w-[17ch] text-[clamp(2.25rem,3.4vw,2.875rem)] leading-[1.02] font-bold tracking-[-0.045em] text-balance">
            Access is a database fact.
          </h2>
          <p className="mt-5 max-w-[45ch] text-[15px] leading-[1.6] text-[var(--color-muted)]">
            Owners, admins, members, and viewers are enforced by row level
            security in Postgres. A removed teammate loses access on the next
            request.
          </p>
          <p className="mt-4 max-w-[45ch] text-[15px] leading-[1.6] text-[var(--color-muted)]">
            <strong className="font-medium text-[var(--color-foreground)]">
              Hiding a button is not a permission.
            </strong>{" "}
            Every table checks the caller’s role before it returns or changes
            a row.
          </p>
        </div>

        <dl data-reveal className="border-t border-[var(--color-border)]">
          {ROLES.map((role) => (
            <div
              key={role.name}
              className="grid grid-cols-[80px_minmax(0,1fr)] items-baseline gap-3 border-b border-[var(--color-border)]/15 py-3"
            >
              <dt className="text-xs font-bold">{role.name}</dt>
              <dd className="text-xs leading-[1.5] text-[var(--color-muted)]">
                {role.detail}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
