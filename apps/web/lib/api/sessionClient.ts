import type { SupabaseClient } from "@supabase/supabase-js";

import { createApiClient, type ApiClient } from "./client";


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