import { isWorkspaceId, type WorkspaceId } from "@teammate/shared";

export type SettingsFocus =
  | { readonly kind: "present"; readonly workspaceId: WorkspaceId }
  | { readonly kind: "absent" };

export function resolveSettingsFocus(raw: string | undefined): SettingsFocus {
  if (!raw) return { kind: "absent" };
  if (!isWorkspaceId(raw)) return { kind: "absent" };
  return { kind: "present", workspaceId: raw };
}