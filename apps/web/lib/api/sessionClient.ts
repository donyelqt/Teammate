import type { SupabaseClient } from "@supabase/supabase-js";

import { createApiClient, type ApiClient } from "./client";

/**
 * Build an API client authenticated with the Supabase session JWT.
 *
 * The FastAPI backend verifies that JWT against Supabase's JWKS and uses its
 * `sub` claim as the caller, so every request must carry the current access
 * token. The token is read lazily per request so refresh is handled by Supabase.
 */
export function createAuthedApiClient(
  supabase: SupabaseClient,
  options?: { baseUrl?: string },
): ApiClient {
  return createApiClient({
    baseUrl: options?.baseUrl,
    getToken: async (): Promise<string | null> => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      return session?.access_token ?? null;
    },
  });
}