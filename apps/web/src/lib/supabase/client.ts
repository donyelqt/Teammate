import { createBrowserClient } from "@supabase/ssr";

import { readPublicEnvSafe } from "../env";

function createBrowserSupabaseClient() {
  const { supabaseUrl, supabaseAnonKey } = readPublicEnvSafe();
  return createBrowserClient(supabaseUrl, supabaseAnonKey);
}

let client: ReturnType<typeof createBrowserSupabaseClient> | undefined;

export function createClient() {
  if (client === undefined) {
    client = createBrowserSupabaseClient();
  }
  return client;
}
