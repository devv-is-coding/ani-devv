import { createClient } from "@supabase/supabase-js";

import { supabaseConfig } from "./config";
import type { Database } from "./types";

/** Server client with no session, for public data that is safe to cache. */
export const publicClient = () =>
  supabaseConfig
    ? createClient<Database>(supabaseConfig.url, supabaseConfig.key, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;
