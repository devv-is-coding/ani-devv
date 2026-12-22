/**
 * Cloudflare Turnstile, which tells people from bots. It hands out a token, and the
 * token goes to Supabase with the sign-in. Supabase has the secret key and does the
 * checking: sign-ins go straight there, so a check on our own server could be skipped.
 */
export const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";

/** Public by design. An empty setting turns the check off, for a site with its own Supabase. */
export const TURNSTILE_SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "0x4AAAAAAG7uOAlOLRMGzUQY";

const SCRIPT = `${TURNSTILE_ORIGIN}/turnstile/v0/api.js?render=explicit`;
/** Most checks take a second or two. After this Supabase decides without a token. */
const WAIT_MS = 10_000;

interface Turnstile {
  render(container: HTMLElement, options: Record<string, unknown>): string | null | undefined;
  reset(widget: string): void;
  remove(widget: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      script.remove();
      // The next form may try again.
      loading = null;
      reject(new Error("Turnstile didn't load"));
    };
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}

export interface BotCheck {
  /** A token for one request. Undefined when there is none: Supabase then decides. */
  token(): Promise<string | undefined>;
  /** Every token works once, so ask for a new one after each request. */
  renew(): void;
  stop(): void;
}

/** `action` is the name of the form in Cloudflare's numbers. */
export function startBotCheck(container: HTMLElement, action: string): BotCheck {
  let turnstile: Turnstile | null = null;
  let widget: string | null = null;
  let current: string | undefined;
  /** False once waiting is useless: blocked, failed, or a person has to press something. */
  let coming = true;
  let stopped = false;
  let waiting: Array<() => void> = [];

  function update(token: string | undefined, more: boolean) {
    current = token;
    coming = more;
    if (token === undefined && more) return;
    for (const wake of waiting) wake();
    waiting = [];
  }

  loadTurnstile()
    .then((loaded) => {
      if (stopped) return;
      turnstile = loaded;
      widget =
        loaded.render(container, {
          sitekey: TURNSTILE_SITE_KEY,
          action,
          theme: "dark",
          size: "flexible",
          // The token goes with the request, not with the form.
          "response-field": false,
          callback: (token: string) => update(token, true),
          "expired-callback": () => update(undefined, true),
          "before-interactive-callback": () => update(undefined, false),
          "after-interactive-callback": () => update(current, true),
          // It tries again by itself. True means that we have dealt with it.
          "error-callback": () => {
            update(undefined, false);
            return true;
          },
        }) ?? null;
      if (widget === null) update(undefined, false);
    })
    .catch(() => update(undefined, false));

  return {
    async token() {
      if (current === undefined && coming && !stopped) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, WAIT_MS);
          waiting.push(() => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
      return current;
    },
    renew() {
      if (stopped || !turnstile || widget === null) return;
      update(undefined, true);
      turnstile.reset(widget);
    },
    stop() {
      stopped = true;
      update(undefined, false);
      if (turnstile && widget !== null) turnstile.remove(widget);
      widget = null;
    },
  };
}
