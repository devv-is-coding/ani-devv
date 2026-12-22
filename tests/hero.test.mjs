import assert from "node:assert/strict";
import { test } from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { loadApp } from "./load-app.mjs";

// The real one refuses hosts that aren't in next.config.ts, which it doesn't read here.
const { Hero } = await loadApp("components/home/hero.tsx", {
  stubs: {
    "next/image": `
      export default () => null;
      export const getImageProps = ({ src }) => ({ props: { src, srcSet: src } });`,
  },
});

const item = (id) => ({
  ref: { id, title: `Show ${id}`, cover: null, color: null, episodes: 12, format: "tv" },
  banner: `https://media.kitsu.app/anime/${id}/cover_image/b.jpg`, cover: null, meta: "TV", synopsis: "Text.", aired: 3,
});
const render = (...ids) => renderToStaticMarkup(createElement(Hero, { items: ids.map(item) }));
const count = (html, text) => html.split(text).length - 1;

test("the hero starts on the first title, with one clock running", () => {
  const html = render(1, 2, 3);
  assert.match(html, /<h1[^>]*>Show 1<\/h1>/);
  assert.equal(count(html, "<h1"), 1);
  assert.equal(count(html, "hero-clock"), 1);
  // Only the first picture is in the page. It is simply there, without sliding in.
  assert.equal(count(html, "<picture"), 1);
  assert.doesNotMatch(html, /hero-enter|hero-leave/);
});

test("the other titles only hold their space", () => {
  const html = render(1, 2, 3);
  assert.equal(count(html, 'aria-hidden="true" class="invisible'), 2);
  assert.equal(count(html, 'href="/anime/'), 1);
});

test("a single title doesn't move", () => {
  const html = render(1);
  assert.doesNotMatch(html, /hero-clock/);
});

test("a title without a banner or a synopsis is shown with its cover", () => {
  const bare = { ...item(1), banner: null, cover: "https://media.kitsu.app/anime/1/cover.jpg", synopsis: "" };
  const html = renderToStaticMarkup(createElement(Hero, { items: [bare, item(2)] }));
  assert.match(html, /<h1[^>]*>Show 1<\/h1>/);
  assert.match(html, /cover\.jpg/);
  assert.doesNotMatch(html, /<source/);
  const nothing = renderToStaticMarkup(createElement(Hero, { items: [{ ...bare, cover: null }] }));
  assert.match(nothing, /<h1[^>]*>Show 1<\/h1>/);
});
