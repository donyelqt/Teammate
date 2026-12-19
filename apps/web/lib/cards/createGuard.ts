export type CreateBlocker = "empty" | "no-repository" | "no-user";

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

export function blockerNotice(blocker: CreateBlocker | null): string | null {
  if (!blocker || blocker === "empty") return null;
  return BLOCKER_MESSAGES[blocker];
}

export type ComposerRestore = "close" | "keep";

export function composerRestore(blocker: CreateBlocker | null): ComposerRestore {
  return blocker === null || blocker === "empty" ? "close" : "keep";
}
