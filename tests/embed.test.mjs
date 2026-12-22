import assert from "node:assert/strict";
import { test } from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";

import { loadApp } from "./load-app.mjs";

const { aniflow } = await loadApp("lib/streaming/providers/aniflow.ts");
const { forPlayer } = await loadApp("lib/streaming/for-player.ts");
const { sampleStreams } = await loadApp("lib/streaming/providers/samples.ts");

const OFF = { STREAM_SAMPLES: undefined };

const ANIME = {
  id: 16498,
  idMal: 16498,
  title: { romaji: "Shingeki no Kyojin", english: "Attack on Titan", native: null },
  status: "finished",
  episodes: 25,
  nextAiringEpisode: null,
  bannerImage: null,
  coverImage: { extraLarge: null, large: null, color: null },
  episodeList: [],
  relations: [],
  streamingLinks: [
    { id: 1, site: "Crunchyroll", url: "https://www.crunchyroll.com/aot", color: null, iconUrl: null, note: null },
  ],
};

/** Known by its MyAnimeList number only, so AniFlow has no address for it. */
const NO_ANILIST = { ...ANIME, id: 1_000_016_498 };

const file = (kind) => ({
  id: `test:${kind}`,
  provider: "test",
  label: `Test ${kind}`,
  kind,
  url: `https://media.test/video.${kind}`,
  subtitles: [],
});
const EMBED = {
  id: "test:embed",
  provider: "test",
  label: "Test embed",
  kind: "embed",
  url: "https://api.aniflow.cc/embed/1",
};

// Loaded first: tests start at once, and some of them change the environment.
/** The real store stays "loading" outside a browser, and then no player is shown. */
const READY_STORE = `
  const state = {
    phase: "ready", member: null, library: { progress: {} },
    preferences: { autoplayNext: true, playbackRate: 1, audioLanguage: null },
  };
  export const useLibraryState = (selector) => selector(state);
  export const updateLibrary = () => {};
  export const updatePreferences = () => {};
  export const saveNow = async () => {};`;

const { WatchPlayer } = await loadApp("components/player/watch-player.tsx", {
  stubs: { "@/lib/library/store": READY_STORE },
});

// Provider ------------------------------------------------------------------------

test("aniflow returns embed pages, with the language in the documented address", async () => {
  const sources = await aniflow.getSources(ANIME, 3);
  assert.deepEqual(
    sources.map(({ kind, url }) => ({ kind, url })),
    ["english", "japanese"].map((audio) => ({
      kind: "embed",
      url: `https://api.aniflow.cc/embed/anime/ani/16498/3/audio="${audio}"`,
    })),
  );
  assert.ok(sources.every(({ url }) => URL.canParse(url)));
});

test("aniflow sources are told apart, and claim neither subtitles nor a sub or dub", async () => {
  const sources = await aniflow.getSources(ANIME, 1);
  assert.equal(new Set(sources.map((s) => s.id)).size, sources.length);
  assert.equal(new Set(sources.map((s) => s.label)).size, sources.length);
  for (const source of sources) {
    assert.equal(source.provider, "aniflow");
    assert.equal("subtitles" in source, false);
    // A language doesn't say whether it is the original audio.
    assert.equal(source.audio, undefined);
  }
});

test("aniflow has nothing for an id or episode that can't exist", async () => {
  for (const id of [undefined, null, 0, -1, 1.5, NaN]) {
    assert.deepEqual(await aniflow.getSources({ ...ANIME, id }, 1), []);
  }
  // Titles AniList never had carry this site's own number, which AniFlow can't know.
  for (const id of [1_000_000_021, 1_200_000_021, 1_400_000_021]) {
    assert.deepEqual(await aniflow.getSources({ ...ANIME, id }, 1), []);
  }
  for (const episode of [0, -1, 1.5, NaN]) {
    assert.deepEqual(await aniflow.getSources(ANIME, episode), []);
  }
});

// Registry ------------------------------------------------------------------------

const registered = async (env) =>
  (await loadApp("lib/streaming/registry.ts", { env })).streamProviders.map((p) => p.id);

test("aniflow is always on, after the owner's own videos, and samples never run in production", async () => {
  for (const NODE_ENV of ["development", "production"]) {
    assert.deepEqual(await registered({ ...OFF, NODE_ENV }), ["owned", "aniflow"]);
  }
  assert.deepEqual(await registered({ STREAM_SAMPLES: "on" }), ["owned", "aniflow", "samples"]);
  assert.deepEqual(await registered({ STREAM_SAMPLES: "on", NODE_ENV: "production" }), ["owned", "aniflow"]);
});

// Watch options -------------------------------------------------------------------

test("the host list refuses lookalike addresses, and has the host of every aniflow embed", async () => {
  const urls = [
    "https://evil.test/1", "http://api.aniflow.cc/1", "https://a:b@api.aniflow.cc/1",
    "https://api.aniflow.cc.evil.test/1", "https://api.aniflow.cc:8443/1", "javascript:alert(1)",
  ];
  for (const NODE_ENV of ["development", "production"]) {
    const env = { ...OFF, NODE_ENV };
    const { isAllowedEmbed } = await loadApp("lib/streaming/hosts.ts", { env });
    assert.deepEqual(urls.filter(isAllowedEmbed), []);
    // getWatchOptions doesn't check hosts, so what it returns has to be on the list already.
    const { getWatchOptions } = await loadApp("lib/streaming/index.ts", { env });
    const { sources } = await getWatchOptions(ANIME, 1);
    assert.equal(sources.length, 2);
    assert.ok(sources.every(({ url }) => isAllowedEmbed(url)));
  }
});

test("a provider that fails or never answers is skipped", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { getWatchOptions } = await loadApp("lib/streaming/index.ts", {
    stubs: {
      "./registry": `
        export const episodeProviders = []; export const subtitleProviders = [];
        export const streamProviders = [
          { id: "broken", getSources: async () => { throw new Error("down"); } },
          { id: "stuck", getSources: () => new Promise(() => {}) },
          { id: "fine", getSources: async () => ${JSON.stringify([file("mp4")])} },
        ];`,
    },
  });
  const options = getWatchOptions(ANIME, 1);
  t.mock.timers.tick(5000);
  assert.deepEqual((await options).sources.map((s) => s.id), ["test:mp4"]);
  assert.equal((await options).failed, true);
});

test("aniflow adds sources only for a title it can know, and official services always stay", async () => {
  const { getWatchOptions } = await loadApp("lib/streaming/index.ts", { env: OFF });
  const without = await getWatchOptions(NO_ANILIST, 1);
  const withIt = await getWatchOptions(ANIME, 1);
  assert.deepEqual(without.sources, []);
  assert.equal(without.failed, false);
  assert.deepEqual(withIt.sources.map((s) => s.kind), ["embed", "embed"]);
  assert.deepEqual(without.services, ANIME.streamingLinks);
  assert.deepEqual(withIt.services, ANIME.streamingLinks);
});

test("every source comes back as its provider gave it, with its own subtitles", async () => {
  const own = { language: "en", label: "English", url: "https://media.test/en.vtt" };
  const sources = [{ ...file("hls"), subtitles: [own] }, file("mp4"), EMBED];
  const { getWatchOptions } = await loadApp("lib/streaming/index.ts", {
    stubs: {
      "./registry": `
        export const episodeProviders = [];
        export const streamProviders = [{ id: "s", getSources: async () => ${JSON.stringify(sources)} }];`,
    },
  });
  assert.deepEqual((await getWatchOptions(ANIME, 1)).sources, sources);
});

// Watch player --------------------------------------------------------------------

const watch = (sources) =>
  renderToStaticMarkup(
    createElement(WatchPlayer, {
      anime: { id: ANIME.id }, episode: 1, title: "Test", sources: forPlayer(sources), previousHref: null, nextHref: null,
    }),
  );

test("hls and mp4 sources play in the video player", () => {
  for (const kind of ["hls", "mp4"]) {
    const html = watch([file(kind), EMBED]);
    assert.match(html, /<video/);
    assert.doesNotMatch(html, /its own player/);
  }
});

test("embed sources play in the embed player, never in a video element", () => {
  const html = watch([EMBED, file("hls")]);
  assert.match(html, /Watch now/);
  assert.match(html, /An external player&#x27;s terms, ads and cookies apply/);
  assert.doesNotMatch(html, /Test embed/);
  assert.doesNotMatch(html, /<video/);
});

test("the first source is selected and every source can be picked", () => {
  const html = watch([file("mp4"), EMBED]);
  assert.match(html, /<option value="0" selected="">Option 1<\/option>/);
  assert.match(html, /<option value="1">Option 2<\/option>/);
});

test("provider names and ids never reach the page", async () => {
  const [branded] = await aniflow.getSources(ANIME, 1);
  const privateSource = {
    ...file("mp4"),
    id: "private-cdn:episode-1",
    provider: "private-cdn",
    label: "Private CDN",
  };
  // What the page sends to the browser. The address itself can't be hidden.
  const sent = JSON.stringify(forPlayer([branded, privateSource]).map((source) => ({ ...source, url: "" })));
  assert.doesNotMatch(sent, /aniflow|private.cdn/i);
  const html = watch([branded, privateSource]);
  assert.doesNotMatch(html, /AniFlow|aniflow|private-cdn|Private CDN/);
  assert.match(html, /<option value="0" selected="">Option 1<\/option>/);
  assert.match(html, /<option value="1">Option 2<\/option>/);
  assert.match(html, /This option may not be available\. Try another\./);
});

test("a sample film says that it isn't the anime", async () => {
  assert.match(watch(await sampleStreams.getSources(ANIME, 1)), /This is not the anime/);
});

// Watch page ----------------------------------------------------------------------

async function watchPage(env, { anime = ANIME, stubs = {} } = {}) {
  const { default: WatchPage } = await loadApp("app/watch/[id]/[episode]/page.tsx", {
    env,
    stubs: {
      "@/lib/anime/load": `
        export const parseEpisode = Number;
        export const loadAnime = async () => (${JSON.stringify(anime)});`,
      ...stubs,
    },
  });
  const params = Promise.resolve({ id: String(anime.id), episode: "1" });
  const { prelude } = await prerender(createElement(WatchPage, { params }));
  return new Response(prelude).text();
}

test("official services are offered in place of a player when nothing can play here", async () => {
  const html = await watchPage(OFF, { anime: NO_ANILIST });
  assert.match(html, /Watch episode 1 on an official service/);
  assert.match(html, /href="https:\/\/www\.crunchyroll\.com\/aot"/);
});

test("official services stay listed beside a player", async () => {
  const html = await watchPage(OFF);
  assert.doesNotMatch(html, /on an official service/);
  assert.match(html, /Official services/);
  assert.match(html, /href="https:\/\/www\.crunchyroll\.com\/aot"/);
  assert.match(html, /Option 1/);
  assert.doesNotMatch(html, /AniFlow|aniflow/);
});

test("a title without a listed service gets searches, and no claim that they have it", async () => {
  const html = await watchPage(OFF, { anime: { ...NO_ANILIST, streamingLinks: [] } });
  assert.match(html, /Find episode 1 on an official service/);
  assert.match(html, /these open a search/);
  assert.match(html, /href="https:\/\/www\.crunchyroll\.com\/search\?q=Attack%20on%20Titan"/);
});

test("a source that fails isn't reported as a title without one", async (t) => {
  t.mock.method(console, "error", () => {});
  const stubs = {
    "./registry": `
      export const episodeProviders = []; export const subtitleProviders = [];
      export const streamProviders = [{ id: "broken", getSources: async () => { throw new Error("down"); } }];`,
  };
  const failed = await watchPage(OFF, { anime: { ...ANIME, streamingLinks: [] }, stubs });
  assert.match(failed, /The player couldn(&#x27;|')t load/);
  assert.doesNotMatch(failed, /Find episode 1/);

  const elsewhere = await watchPage(OFF, { stubs });
  assert.match(elsewhere, /couldn(&#x27;|')t check whether it plays here/);
  assert.match(elsewhere, /href="https:\/\/www\.crunchyroll\.com\/aot"/);
});

test("the owner's own video from the database plays in production, for its episode only", async () => {
  const asked = [];
  globalThis.askedFor = asked;
  const rows = [1, 2].map((episode) => ({
    id: `row-${episode}`, episode, label: "Our video", kind: "hls", audio: "sub",
    url: `https://media.test/${episode}.m3u8`, subtitles: [], intro_start: null, intro_end: null, outro_start: null, outro_end: null,
  }));
  const stubs = {
    "@/lib/supabase/public": `
      const query = { select: () => query, order: () => query,
        eq: (column, value) => { globalThis.askedFor.push([column, value]); return query; },
        then: (done) => done({ data: ${JSON.stringify(rows)}, error: null }) };
      export const publicClient = () => ({ from: () => query });`,
  };
  const { getWatchOptions } = await loadApp("lib/streaming/index.ts", {
    env: { ...OFF, NODE_ENV: "production" }, stubs,
  });
  const { sources, failed } = await getWatchOptions(ANIME, 2);
  // First, because the player starts with the first source. AniFlow's two embeds follow.
  const [own, ...others] = sources;
  assert.deepEqual([own.id, own.url, own.audio], ["owned:row-2", "https://media.test/2.m3u8", "sub"]);
  assert.deepEqual(others.map(({ provider }) => provider), ["aniflow", "aniflow"]);
  assert.equal(failed, false);
  assert.deepEqual(asked[0], ["anime_id", ANIME.id]);
  // Without AniFlow, so it is this video that gives the page its player.
  assert.doesNotMatch(await watchPage(OFF, { anime: NO_ANILIST, stubs }), /on an official service/);
});

test("an authorized source gives the same answer on localhost and in production", async () => {
  const row = {
    id: "row", episode: 1, label: "Our video", kind: "hls", audio: "dub", url: "https://media.test/1.m3u8",
    subtitles: [{ language: "en", label: "English", url: "https://media.test/en.vtt" }],
    intro_start: 10, intro_end: 90, outro_start: 1300, outro_end: 1390,
  };
  const stubs = {
    "@/lib/supabase/public": `
      const query = { select: () => query, order: () => query, eq: () => query,
        then: (done) => done({ data: [${JSON.stringify(row)}], error: null }) };
      export const publicClient = () => ({ from: () => query });`,
  };
  const answer = async (NODE_ENV) => {
    const { getEpisodes, getWatchOptions } = await loadApp("lib/streaming/index.ts", { env: { ...OFF, NODE_ENV }, stubs });
    return { options: await getWatchOptions(ANIME, 1), episodes: await getEpisodes(ANIME, 1_800_000_000) };
  };
  const production = await answer("production");
  assert.deepEqual(production, await answer("development"));
  const [source] = production.options.sources;
  assert.deepEqual([source.kind, source.audio, source.subtitles, source.skips.length], ["hls", "dub", row.subtitles, 2]);
  assert.deepEqual(production.episodes[0].audio, ["dub"]);
});
