/** The API routes and metadata files, with the data layer replaced. */
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { loadApp } from "./load-app.mjs";

const { redact } = await loadApp("lib/monitoring/report.ts");

const ANIME = {
  id: 1, title: { romaji: "Show", english: null, native: null },
  coverImage: { large: "https://media.kitsu.app/anime/1/a.jpg", extraLarge: null, color: null },
  format: "tv", status: "airing", season: null, seasonYear: 2026, episodes: 12, averageScore: null,
  genres: [], isAdult: false, nextAiringEpisode: { episode: 3, airingAt: 1_800_000_000 },
};
const DATA = {
  "@/lib/anime": `
    export const MAX_IDS_PER_REQUEST = 50;
    const answer = () => {
      if (globalThis.__down) throw new Error("The catalog is down");
      return { items: [${JSON.stringify(ANIME)}], pageInfo: {} };
    };
    export const searchAnime = async (query) => { globalThis.__queries.push(query); return answer(); };
    export const getFeatured = async () => answer();
    export const getRecommendations = async () => answer().items;
    export const getVersions = async (anime) => ({ aired: 5, ...(anime ? { title: anime } : { airing: 4 }) });
    export const getCurrentSeason = async () => ({ season: "fall", year: 2026 });`,
};
const request = (path, init = {}) => {
  const url = `https://site.test${path}`;
  return Object.assign(new Request(url, init), { nextUrl: new URL(url) });
};

beforeEach((t) => {
  t.mock.method(console, "error", () => {});
  globalThis.__down = false;
  globalThis.__queries = [];
  for (const name of ["bucket", "metrics"]) delete globalThis[Symbol.for(`anidevv.${name}`)];
});

test("suggest answers with titles, and says so when the catalog is down", async () => {
  const { GET } = await loadApp("app/api/suggest/route.ts", { stubs: DATA });
  assert.deepEqual(await (await GET(request("/api/suggest?q=a"))).json(), []);
  const [found] = await (await GET(request("/api/suggest?q=show"))).json();
  assert.deepEqual([found.id, found.title], [1, "Show"]);
  globalThis.__down = true;
  assert.equal((await GET(request("/api/suggest?q=show"))).status, 503);
});

test("refresh takes up to 50 real ids and answers with saved-title details", async () => {
  const { GET } = await loadApp("app/api/refresh/route.ts", { stubs: DATA });
  const [ref] = await (await GET(request("/api/refresh?ids=1,1,x,-3,2"))).json();
  assert.deepEqual(globalThis.__queries[0].ids, [1, 2]);
  assert.deepEqual([ref.id, ref.status, ref.nextAiringEpisode.episode], [1, "airing", 3]);
  const many = Array.from({ length: 51 }, (_, i) => i + 1).join(",");
  for (const ids of ["", "x", many]) {
    assert.equal((await GET(request(`/api/refresh?ids=${ids}`))).status, 400, ids);
  }
});

test("health answers without asking anyone, and keeps its counters private", async () => {
  const env = { METRICS_TOKEN: "t0ken", KV_REST_API_URL: undefined, NEXT_PUBLIC_SUPABASE_URL: undefined };
  const { GET } = await loadApp("app/api/health/route.ts", { env });
  const { recordFailure } = await loadApp("lib/monitoring/metrics.ts");
  const read = async (headers) => (await GET(request("/api/health", { headers }))).json();
  process.env.METRICS_TOKEN = "t0ken";
  try {
    const before = await read();
    assert.deepEqual([before.status, before.services.catalog, before.services.database], ["ok", "off", "off"]);
    recordFailure("kitsu", "timeout");
    const after = await read();
    assert.deepEqual([after.status, "metrics" in after], ["degraded", false]);
    assert.equal("metrics" in (await read({ authorization: "Bearer wrong" })), false);
    assert.equal((await read({ authorization: "Bearer t0ken" })).metrics.kitsu.kinds.timeout, 1);
  } finally {
    delete process.env.METRICS_TOKEN;
  }
});

test("live tells what changed, for the site or for one title", async () => {
  const { GET } = await loadApp("app/api/live/route.ts", { stubs: DATA });
  assert.deepEqual(await (await GET(request("/api/live"))).json(), { aired: 5, airing: 4 });
  assert.deepEqual(await (await GET(request("/api/live?anime=7"))).json(), { aired: 5, title: 7 });
  for (const bad of ["x", "-1", "0", ""]) {
    assert.equal((await GET(request(`/api/live?anime=${bad}`))).status, 400, bad);
  }
});

test("the sync status is only for whoever has the token", async () => {
  const stubs = {
    "@/lib/anime/sources/catalog": `export const readSyncStatus = async () => {
      if (globalThis.__down) throw new Error("down");
      return { titles: 3, tasks: [{ task: "airing", failuresInARow: 2 }] };
    };`,
  };
  const { GET } = await loadApp("app/api/sync/route.ts", { stubs });
  const read = (authorization) => GET(request("/api/sync", authorization ? { headers: { authorization } } : {}));
  assert.equal((await read("Bearer t0ken")).status, 401);
  process.env.METRICS_TOKEN = "t0ken";
  try {
    assert.equal((await read()).status, 401);
    const answer = await (await read("Bearer t0ken")).json();
    assert.deepEqual([answer.status, answer.failing, answer.titles], ["degraded", ["airing"], 3]);
    globalThis.__down = true;
    assert.equal((await read("Bearer t0ken")).status, 503);
  } finally {
    delete process.env.METRICS_TOKEN;
  }
});

test("only our own kind of browser report is accepted", async () => {
  const { POST } = await loadApp("app/api/errors/route.ts");
  const send = async (body) =>
    (await POST(request("/api/errors", { method: "POST", body }))).status;
  assert.equal(await send(JSON.stringify({ event: "page", message: "Broken" })), 204);
  assert.equal(await send(JSON.stringify({ event: "anything", message: "x" })), 400);
  assert.equal(await send("not json"), 400);
  assert.equal(await send("x".repeat(3000)), 400);
});

test("reports hide emails, tokens and what was asked for", () => {
  const text = redact(
    "a.b@example.test failed at https://x.test/auth?token_hash=abc with Bearer abc.def apikey=123",
  );
  for (const secret of ["example.test", "abc", "123"]) assert.equal(text.includes(secret), false, text);
  assert.match(text, /https:\/\/x\.test\/auth/);
});

test("robots and the sitemap use the site's own address", async () => {
  const env = { NEXT_PUBLIC_SITE_URL: "https://anime.test/", VERCEL_PROJECT_PRODUCTION_URL: undefined };
  process.env.NEXT_PUBLIC_SITE_URL = env.NEXT_PUBLIC_SITE_URL;
  try {
    const robots = (await loadApp("app/robots.ts", { env })).default();
    assert.equal(robots.sitemap, "https://anime.test/sitemap.xml");
    const rule = (name) => robots.rules.find(({ userAgent }) => userAgent === name);
    assert.ok(rule("*").disallow.includes("/api/"));
    assert.equal(rule("GPTBot").disallow, "/");
    const sitemap = (await loadApp("app/sitemap.ts", { env, stubs: DATA })).default;
    const urls = (await sitemap()).map((item) => item.url);
    assert.ok(urls.includes("https://anime.test/"));
    assert.ok(urls.includes("https://anime.test/anime/1"));
    assert.equal(new Set(urls).size, urls.length);
    globalThis.__down = true;
    assert.ok((await sitemap()).length > 0);
  } finally {
    delete process.env.NEXT_PUBLIC_SITE_URL;
  }
});
