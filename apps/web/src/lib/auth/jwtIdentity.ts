import type { UserId } from "@teammate/shared";
import { isUserId } from "@teammate/shared";

export function resolveJwtUserId(token: string): UserId | null {
  try {
    const parts = token.split(".");
    const payload = parts[1];
    if (!payload) return null;
    const decoded = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const sub = JSON.parse(decoded).sub;
    if (!isUserId(sub)) return null;
    return sub;
  } catch {
    return null;
  }
}
