import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { supabaseConfig } from "./config";
import type { Database } from "./types";

/** Server client for route handlers, where the session cookie can be written. */
export async function serverClient() {
  if (!supabaseConfig) return null;
  const store = await cookies();
  return createServerClient<Database>(supabaseConfig.url, supabaseConfig.key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (items) => {
        for (const { name, value, options } of items) store.set(name, value, options);
      },
    },
  });
}
