/**
 * Makes pages in a Durable Object, away from the request that asked for them.
 *
 * Next.js needs 30 to 330 ms of processing for a page, the most in a fresh copy of the site. A
 * Worker on the free plan is stopped at about 10. A Durable Object has its own, much larger
 * allowance for each request and is part of the free plan too. So the Worker only sends
 * what page-store.mjs holds, and everything that needs Next.js is made here.
 *
 * It also stays loaded between requests, where a Worker often starts from nothing.
 *
 * There is one for the whole world, in Western Europe. The database is in Ireland and the
 * bucket with saved data is beside it (wrangler.jsonc). Making a page asks both several
 * times, and the visitor is asked only once. More of them would also use up the free plan's
 * daily time sooner: it covers about one that is busy all day.
 */

import { markOf } from "./page-store.mjs";

const ID = "x-page-id";
/** Not an address anyone can open: only the Worker asks it. */
const MARKS = "https://marks.invalid/";
/** Only counts when the object is first made. A new place needs a new name. */
const NAME = "western-europe";
const PLACE = { locationHint: "weur" };
/** Enough for pages that are being made right now. */
const REMEMBERED = 200;

/** @param {{ fetch(request: Request, env: unknown, ctx: unknown): Promise<Response> }} site */
export function pageMaker(site) {
  return class PageMaker {
    made = new Map();

    constructor(state, env) {
      this.state = state;
      this.env = env;
    }

    async fetch(request) {
      const id = request.headers.get(ID);
      if (request.url === MARKS) {
        const ctx = this.made.get(id);
        this.made.delete(id);
        // Forgotten when the object was restarted. Then nobody knows, so it isn't kept.
        return Response.json(ctx ? markOf(ctx) : "failed");
      }
      // One for each request, because a page is marked by it. The object itself has only one.
      const ctx = { waitUntil: (work) => this.state.waitUntil(work), passThroughOnException() {} };
      if (id) {
        if (this.made.size >= REMEMBERED) this.made.delete(this.made.keys().next().value);
        this.made.set(id, ctx);
      }
      return site.fetch(request, this.env, ctx);
    }
  };
}

/**
 * Asks Next.js for an answer. `mark` says afterwards whether it may be kept.
 *
 * @returns {Promise<{ response: Response, mark: () => Promise<string | null> }>}
 */
export async function makePage(request, env, ctx, site) {
  const here = async () => ({ response: await site.fetch(request, env, ctx), mark: async () => markOf(ctx) });
  if (!env.PAGE_MAKER) return here();
  const maker = env.PAGE_MAKER.get(env.PAGE_MAKER.idFromName(NAME), PLACE);
  const id = crypto.randomUUID();
  const asked = new Request(request);
  asked.headers.set(ID, id);
  try {
    const response = await maker.fetch(asked);
    return {
      response,
      mark: async () => (await maker.fetch(new Request(MARKS, { headers: { [ID]: id } }))).json(),
    };
  } catch (error) {
    // Overloaded, restarting or over the day's allowance. What was sent along can't be sent
    // twice, and nobody waits for the answer to a request that was cut off.
    if (request.signal.aborted || (request.method !== "GET" && request.method !== "HEAD")) throw error;
    console.error(JSON.stringify({ level: "error", event: "page-maker", message: String(error) }));
    return here();
  }
}
