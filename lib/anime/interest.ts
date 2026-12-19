import { REQUESTS_ARE_ISOLATED } from "@/lib/shared/runtime";

/**
 * Who is still waiting for an answer.
 *
 * A `use cache` function can't be given an AbortSignal, so it can't know that
 * its visitor left. An API route registers its request here under the key of the
 * query, and the data source looks the key up. The signal fires only when
 * everyone who asked has gone, because two visitors can share one request.
 */
interface Interest {
  parties: Set<AbortSignal>;
  /** A page also wants it, and a page can't tell us when its visitor leaves. */
  permanent: number;
  controller: AbortController;
}

const KEY = Symbol.for("anidevv.interest");
// Next.js can load this module more than once, for pages and for routes.
const store = globalThis as { [KEY]?: Map<string, Interest> };
const interests = (store[KEY] ??= new Map());

export async function withInterest<T>(
  key: string,
  signal: AbortSignal | undefined,
  run: () => Promise<T>,
): Promise<T> {
  // One visitor's request can't act on another's there, so nothing is cancelled.
  if (REQUESTS_ARE_ISOLATED) return run();
  let interest = interests.get(key);
  if (!interest || interest.controller.signal.aborted) {
    interest = { parties: new Set(), permanent: 0, controller: new AbortController() };
    interests.set(key, interest);
  }
  const current = interest;
  const leave = () => {
    if (signal) current.parties.delete(signal);
    else current.permanent--;
    if (current.parties.size > 0 || current.permanent > 0) return;
    current.controller.abort();
    if (interests.get(key) === current) interests.delete(key);
  };

  if (signal) current.parties.add(signal);
  else current.permanent++;
  signal?.addEventListener("abort", leave, { once: true });
  try {
    signal?.throwIfAborted();
    return await run();
  } finally {
    signal?.removeEventListener("abort", leave);
    if (!signal?.aborted) leave();
  }
}

/** Undefined when nobody registered, which means: don't cancel. */
export const interestSignal = (key: string): AbortSignal | undefined =>
  interests.get(key)?.controller.signal;
