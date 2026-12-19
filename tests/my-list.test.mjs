/** Who can open My List. The store is replaced, so each visitor can be set up directly. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { loadApp } from "./load-app.mjs";

const SUPABASE = {
  NEXT_PUBLIC_SUPABASE_URL: "https://project.example.test",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publishable",
};
const saved = { id: 1, title: "Show 1", cover: null, color: null, episodes: 12, format: "tv" };

async function myList(change, env = SUPABASE) {
  const state = {
    phase: "ready",
    member: null,
    guestTitles: 0,
    library: {
      entries: { 1: { anime: saved, status: "planning", favorite: false, updatedAt: 1 } },
      progress: {},
      collections: [],
    },
    ...change,
  };
  const { LibraryView } = await loadApp("components/library/library-view.tsx", {
    env,
    stubs: {
      "@/lib/library/store": `
        const state = ${JSON.stringify(state)};
        export const useLibraryState = (selector) => selector(state);
        export const updateLibrary = () => true, newId = () => "id", retryLoad = () => {};
        export const addGuestLibrary = () => {}, keepGuestLibrary = () => {};`,
    },
  });
  return renderToStaticMarkup(createElement(LibraryView));
}

test("a guest is asked to sign in, and told that saved titles are kept", async () => {
  const html = await myList({});
  assert.match(html, /Sign in to open My List/);
  assert.match(html, /href="\/login\?next=\/library"/);
  assert.match(html, /saved in this browser is kept/);
  assert.doesNotMatch(html, /Show 1/);
});

test("a member sees the list, and is offered what was saved before signing in", async () => {
  const member = { id: "user-1", email: "a@example.test", displayName: "Ana" };
  const html = await myList({ member, guestTitles: 2 });
  assert.match(html, /Show 1/);
  assert.match(html, /2 titles were saved in this browser/);
  assert.match(html, /Add to my account/);
  assert.doesNotMatch(html, /Sign in to open My List/);
});

test("nobody is asked to sign in before it is known who they are", async () => {
  assert.doesNotMatch(await myList({ phase: "loading" }), /Sign in/);
});

test("without accounts the list stays locked, with no link that leads nowhere", async () => {
  const html = await myList({}, {});
  assert.match(html, /Accounts aren&#x27;t set up/);
  assert.doesNotMatch(html, /Show 1|\/login/);
});
