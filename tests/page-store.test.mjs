/** Finished pages kept in front of Next.js on Cloudflare: what is kept, for whom, and when not. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { loadApp } from "./load-app.mjs";
import { servePage } from "../lib/shared/page-store.mjs";

const VERSION = { CF_VERSION_METADATA: { id: "v1" } };
const HTML = { "Content-Type": "text/html; charset=utf-8" };
const page = (text, headers = {}) =>
  new Response(`<html>${text}</html>`, { headers: { ...HTML, "Cache-Control": "private, no-store", ...headers } });

/** A site with a working cache. `render` makes a page, and `rendered` lists what was made. */
function site(render = (request) => page(new URL(request.url).pathname), env = VERSION) {
  const kept = new Map();
  const rendered = [];
  const refreshed = [];
  let waiting = [];
  globalThis.caches = {
    open: async () => ({
      match: async (key) => kept.get(key)?.clone(),
      put: async (key, response) => void kept.set(key, response),
      delete: async (key) => kept.delete(key),
    }),
  };
  async function ask(path, { headers = {}, method = "GET" } = {}) {
    const request = new Request(`https://site.test${path}`, { headers, method });
    const ctx = { waitUntil: (work) => void waiting.push(work) };
    const answer = await servePage(request, { ...env, WORKER_SELF_REFERENCE: self }, ctx, async (inner) => {
      rendered.push(inner);
      return render(inner, ctx);
    });
    return { status: answer.status, store: answer.headers.get("x-page-store"), headers: answer.headers, text: await answer.text() };
  }
  const self = {
    fetch: async (request) => {
      refreshed.push(request.url);
      const url = new URL(request.url);
      const { text } = await ask(url.pathname + url.search, { headers: request.headers });
      return new Response(text);
    },
  };
  const settle = async () => {
    while (waiting.length > 0) await Promise.all(waiting.splice(0));
  };
  return { kept, rendered, refreshed, settle, ask: async (...args) => {
    const answer = await ask(...args);
    await settle();
    return answer;
  } };
}

test("a page is made once, then sent from the store with its own headers", async () => {
  const { ask, rendered } = site(() => page("one", { "Content-Security-Policy": "frame-ancestors 'none'", Vary: "rsc" }));
  const first = await ask("/anime/1");
  const second = await ask("/anime/1");
  assert.deepEqual([first.store, second.store, rendered.length], ["miss", "hit", 1]);
  assert.equal(second.text, first.text);
  for (const name of ["cache-control", "content-security-policy", "content-type", "vary"]) {
    assert.equal(second.headers.get(name), first.headers.get(name), name);
  }
});

test("an older page is sent at once, and a request of its own makes the new one", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  let count = 0;
  const { ask, refreshed } = site(() => page(`version ${++count}`));
  await ask("/anime/1");
  t.mock.timers.tick(10 * 60_000);
  const older = await ask("/anime/1");
  assert.deepEqual([older.store, older.text], ["stale", "<html>version 1</html>"]);
  assert.equal(refreshed.length, 1);
  const newer = await ask("/anime/1");
  assert.deepEqual([newer.store, newer.text], ["hit", "<html>version 2</html>"]);
});

test("a page that is too old is made again", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  const { ask, rendered } = site();
  await ask("/schedule");
  t.mock.timers.tick(61 * 60_000);
  assert.equal((await ask("/schedule")).store, "miss");
  assert.equal(rendered.length, 2);
});

test("a failed page isn't kept, and leaves the older one in place", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  const { leavePageOut } = await loadApp("lib/shared/page-mark.ts");
  const context = Symbol.for("__cloudflare-context__");
  t.after(() => delete globalThis[context]);
  let reason = null;
  const { ask } = site((_, ctx) => {
    globalThis[context] = { ctx };
    if (reason) leavePageOut(reason);
    return page(reason ?? "good");
  });
  await ask("/anime/1");
  t.mock.timers.tick(10 * 60_000);
  reason = "failed";
  assert.equal((await ask("/anime/1")).text, "<html>good</html>");
  assert.equal((await ask("/anime/1")).text, "<html>good</html>");
  assert.equal((await ask("/anime/2")).store, "miss");
  assert.equal((await ask("/anime/2")).store, "miss");

  // A title that was taken out must not live on in the store.
  t.mock.timers.tick(10 * 60_000);
  reason = "missing";
  await ask("/anime/1");
  assert.deepEqual(await ask("/anime/1").then(({ store, text }) => [store, text]), ["miss", "<html>missing</html>"]);
});

test("outside Cloudflare leaving a page out does nothing", async () => {
  const { leavePageOut } = await loadApp("lib/shared/page-mark.ts");
  assert.doesNotThrow(() => leavePageOut("failed"));
});

test("errors, redirects, cookies, half a page and unknown variations aren't kept", async () => {
  const answers = {
    "/anime/1": () => new Response("down", { status: 500, headers: HTML }),
    "/anime/2": () => new Response(null, { status: 307, headers: { Location: "/" } }),
    "/anime/3": () => page("mine", { "Set-Cookie": "a=1" }),
    "/anime/4": () => new Response("<html>cut off", { headers: HTML }),
    "/anime/5": () => page("varies", { Vary: "rsc, accept-language" }),
  };
  const { ask, kept } = site((request) => answers[new URL(request.url).pathname]());
  for (const path of Object.keys(answers)) await ask(path);
  assert.equal(kept.size, 0);
});

test("sign-in links, forms and other addresses go straight to Next.js, untouched", async () => {
  const { ask, kept, rendered } = site();
  const cookie = { headers: { cookie: "session=1" } };
  for (const path of ["/auth/confirm?token_hash=secret", "/auth/callback?code=secret", "/reset-password?code=secret", "/api/suggest?q=a", "/api/recommendations?ids=1", "/api/sync", "/anime/1/more", "/anime/x"]) {
    assert.equal((await ask(path, cookie)).store, null, path);
    assert.equal(rendered.at(-1).headers.get("cookie"), "session=1", path);
  }
  await ask("/anime/1", { method: "POST" });
  await ask("/anime/1", { headers: { "Next-Action": "x" } });
  await ask("/anime/1", { headers: { cookie: "__prerender_bypass=x" } });
  assert.equal(kept.size, 0);
});

test("a kept page is made without anything that belongs to the visitor", async () => {
  const { ask, rendered } = site();
  await ask("/anime/1", { headers: { cookie: "session=1", authorization: "Bearer x", "x-other": "1", "x-forwarded-for": "1.2.3.4" } });
  const { headers } = rendered[0];
  assert.deepEqual(["cookie", "authorization", "x-other"].map((name) => headers.get(name)), [null, null, null]);
  // The search limit counts visitors by address.
  assert.equal(headers.get("x-forwarded-for"), "1.2.3.4");
});

test("every title shares one prefetched frame, but never its page", async () => {
  const { ask, rendered } = site((request) =>
    new Response(new URL(request.url).pathname, { headers: { "Content-Type": "text/x-component", Vary: "rsc, next-router-prefetch" } }));
  const prefetch = (part) => ({ headers: { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": part } });
  assert.equal((await ask("/anime/1?_rsc=a", prefetch("/_tree"))).store, "miss");
  assert.equal((await ask("/anime/2?_rsc=b", prefetch("/_tree"))).store, "hit");
  assert.equal((await ask("/anime/2?_rsc=c", prefetch("/_index"))).store, "miss");
  assert.equal((await ask("/watch/2/1?_rsc=a", prefetch("/_tree"))).store, "miss");
  assert.equal((await ask("/anime/1?_rsc=d", { headers: { RSC: "1" } })).text, "/anime/1");
  assert.equal((await ask("/anime/2?_rsc=d", { headers: { RSC: "1" } })).text, "/anime/2");
  assert.equal(rendered.length, 5);
});

test("pages, page data, hosts, searches and kinds of bot are kept apart", async () => {
  const { ask, kept } = site();
  await ask("/anime/1");
  await ask("/anime/1", { headers: { RSC: "1", "Next-Router-State-Tree": "a" } });
  await ask("/anime/1", { headers: { RSC: "1", "Next-Router-State-Tree": "b" } });
  await ask("/anime/1", { headers: { "user-agent": "Twitterbot/1.0" } });
  await ask("/anime/1", { headers: { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" } });
  await ask("/search?q=a");
  await ask("/search?q=b");
  assert.equal(kept.size, 7);
  assert.ok([...kept.keys()].every((key) => !key.includes("q=")), "search words stay out of the key");
});

test("a new version starts empty, and without a version nothing is kept", async () => {
  const first = site();
  await first.ask("/anime/1");
  const key = [...first.kept.keys()][0];
  const second = site(undefined, { CF_VERSION_METADATA: { id: "v2" } });
  await second.ask("/anime/1");
  assert.notEqual([...second.kept.keys()][0], key);
  const none = site(undefined, {});
  await none.ask("/anime/1");
  assert.equal(none.kept.size, 0);
});

test("a broken cache never takes the page down", async (t) => {
  t.mock.method(console, "error", () => {});
  const { ask } = site();
  globalThis.caches = { open: async () => { throw new Error("down"); } };
  assert.deepEqual(await ask("/anime/1").then(({ status, text }) => [status, text]), [200, "<html>/anime/1</html>"]);
});
