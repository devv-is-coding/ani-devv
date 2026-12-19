import { createBrowserClient } from "@supabase/ssr";

import { supabaseConfig } from "./config";
import type { Database } from "./types";

/** The browser refuses a larger `keepalive` request. */
const KEEPALIVE_LIMIT = 60_000;

/** Lets a save finish when the page is being left. */
const fetchEvenWhenLeaving: typeof fetch = (input, init) => {
  const leaving = document.visibilityState === "hidden";
  const small = typeof init?.body === "string" && init.body.length < KEEPALIVE_LIMIT / 3;
  return fetch(input, leaving && small ? { ...init, keepalive: true } : init);
};

/** Browser client. `createBrowserClient` returns one shared instance. */
export const browserClient = () =>
  supabaseConfig
    ? createBrowserClient<Database>(supabaseConfig.url, supabaseConfig.key, {
        global: { fetch: fetchEvenWhenLeaving },
      })
    : null;
