/** Why a create cannot start, or null when it can. */
export type CreateBlocker = "empty" | "no-repository" | "no-user";

/** Reports the first reason a create must not run, before any state is cleared. */
export function createBlocker(input: {
  title: string;
  hasRepository: boolean;
  hasUser: boolean;
}): CreateBlocker | null {
  if (!input.title.trim()) return "empty";
  if (!input.hasRepository) return "no-repository";
  if (!input.hasUser) return "no-user";
  return null;
}

const BLOCKER_MESSAGES: Record<Exclude<CreateBlocker, "empty">, string> = {
  "no-repository": "Could not create card. The board is still loading; try again.",
  "no-user": "Could not create card. Your session has not loaded; try again.",
};

/** The notice for a blocked create, or null when nothing is wrong. */
export function blockerNotice(blocker: CreateBlocker | null): string | null {
  if (!blocker || blocker === "empty") return null;
  return BLOCKER_MESSAGES[blocker];
}

/** What the composer must do before the create is attempted. */
export type ComposerRestore = "close" | "keep";

/**
 * A create the handler cannot run must leave the composer open with the
 * typed title so the user can retry. Clearing it first destroyed the title
 * whenever the repository or the session was not ready yet.
 */
export function composerRestore(blocker: CreateBlocker | null): ComposerRestore {
  return blocker === null || blocker === "empty" ? "close" : "keep";
}
