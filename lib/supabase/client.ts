import { createBrowserClient } from "@supabase/ssr";

import { supabaseConfig } from "./config";
import type { Database } from "./types";

/** Browser client. `createBrowserClient` returns one shared instance. */
export const browserClient = () =>
  supabaseConfig
    ? createBrowserClient<Database>(supabaseConfig.url, supabaseConfig.key)
    : null;
