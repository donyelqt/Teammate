import type { UserId } from "@teammate/shared";
import { isUserId } from "@teammate/shared";

/**
 * A Supabase access token carries the user id in the `sub` claim. The token
 * is base64url encoded, so the payload tolerates the URL-safe alphabet.
 * Returns null for any token whose payload cannot be read as a user id, so
 * the caller can leave the identity unset rather than guess.
 */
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
