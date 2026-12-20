/** Pages made in a Durable Object on Cloudflare: what reaches it, and what happens without it. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { loadApp } from "./load-app.mjs";
import { makePage, pageMaker } from "../lib/shared/page-maker.mjs";

/** A Worker with a Durable Object for each name. `site` stands for Next.js. */
function worker(site) {
  const PageMaker = pageMaker(site);
  const objects = new Map();
  const PAGE_MAKER = {
    idFromName: (name) => name,
    get(name) {
      if (!objects.has(name)) objects.set(name, new PageMaker({ waitUntil() {} }, { inside: name }));
      return objects.get(name);
    },
  };
  return { env: { PAGE_MAKER }, objects };
}
const get = (path, init) => new Request(`https://site.test${path}`, init);
const ctx = () => ({ waitUntil() {} });

test("the page is made inside the object, one for each part of the world", async () => {
  const { env, objects } = worker({ fetch: async (request, inside) => Response.json([request.url, inside.inside]) });
  const near = Object.assign(get("/anime/1"), { cf: { continent: "AS" } });
  const { response } = await makePage(near, env, ctx(), null);
  assert.deepEqual(await response.json(), ["https://site.test/anime/1", "AS"]);
  await makePage(get("/"), env, ctx(), null);
  assert.deepEqual([...objects.keys()], ["AS", "world"]);
});

test("what a form sends reaches Next.js with its headers", async () => {
  const { env } = worker({ fetch: async (request) => Response.json([request.method, request.headers.get("cookie"), await request.text()]) });
  const { response } = await makePage(get("/api/x", { method: "POST", body: "hello", headers: { cookie: "a=1" } }), env, ctx(), null);
  assert.deepEqual(await response.json(), ["POST", "a=1", "hello"]);
});

test("a page marked while its last part is made is told apart from the others", async (t) => {
  const { leavePageOut } = await loadApp("lib/shared/page-mark.ts");
  const context = Symbol.for("__cloudflare-context__");
  t.after(() => delete globalThis[context]);
  const { env } = worker({
    fetch: async (request, _, own) =>
      new Response(new ReadableStream({
        pull(stream) {
          globalThis[context] = { ctx: own };
          if (request.url.endsWith("/2")) leavePageOut("missing");
          stream.close();
        },
      }, { highWaterMark: 0 })),
  });
  const pages = await Promise.all(["/anime/1", "/anime/2"].map((path) => makePage(get(path), env, ctx(), null)));
  for (const { response } of pages) await response.text();
  assert.deepEqual(await Promise.all(pages.map(({ mark }) => mark())), [null, "missing"]);
  // Asked again, or after a restart, nobody knows.
  assert.equal(await pages[0].mark(), "failed");
});

test("without the object the Worker makes the page itself", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const site = { fetch: async () => new Response("here") };
  const none = await makePage(get("/"), {}, ctx(), site);
  assert.deepEqual([await none.response.text(), await none.mark()], ["here", null]);

  const down = { PAGE_MAKER: { idFromName: String, get: () => ({ fetch: async () => { throw new Error("overloaded"); } }) } };
  assert.equal(await (await makePage(get("/"), down, ctx(), site)).response.text(), "here");
  assert.equal(log.mock.callCount(), 1);
  await assert.rejects(makePage(get("/api/x", { method: "POST", body: "once" }), down, ctx(), site), /overloaded/);
  await assert.rejects(makePage(get("/", { signal: AbortSignal.abort() }), down, ctx(), site));
});
