import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { readPublicEnvSafe } from "../env";

let client: SupabaseClient<any, "public"> | undefined;

export function createClient() {
  if (client === undefined) {
    const { supabaseUrl, supabaseAnonKey } = readPublicEnvSafe();
    client = createBrowserClient(supabaseUrl, supabaseAnonKey);
  }
  return client;
}
