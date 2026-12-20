import assert from "node:assert/strict";
import { test } from "node:test";

import { safeNextPath } from "../lib/auth/next-path.ts";
import { loadApp } from "./load-app.mjs";

const { NO_FILTERS, browseHref, parseFilters, toSearchQuery } = await loadApp("lib/search-params.ts");

test("valid filters survive a round trip through the URL", () => {
  const filters = {
    ...NO_FILTERS, q: "one piece", genre: "Sci-Fi", season: "fall", year: 2026,
    status: "airing", format: "tv", sort: "score", page: 3,
  };
  const url = new URL(browseHref(filters), "https://x.test");
  assert.deepEqual(parseFilters(Object.fromEntries(url.searchParams)), filters);
});

test("invalid filters are ignored", () => {
  assert.deepEqual(
    parseFilters({ genre: "Hentai", season: "x", year: "12", status: "toString", format: "unknown", sort: "__proto__", page: "-1" }),
    NO_FILTERS,
  );
  assert.equal(parseFilters({ q: ["a", "b"] }).q, "a");
  assert.equal(parseFilters({ q: "x".repeat(500) }).q.length, 100);
  assert.equal(browseHref(NO_FILTERS), "/search");
});

test("empty filters are left out of the query", () => {
  const query = toSearchQuery(NO_FILTERS, 24);
  assert.deepEqual(Object.entries(query).filter(([, v]) => v !== undefined), [["page", 1], ["perPage", 24]]);
});

test("sign-in only returns to a path on this site", () => {
  assert.equal(safeNextPath("/anime/1?x=1#y"), "/anime/1?x=1#y");
  for (const bad of [null, "", "https://evil.test", "//evil.test", "/\\evil.test", "/\t/evil.test", "javascript:alert(1)"]) {
    assert.equal(safeNextPath(bad), "/library", String(bad));
  }
});
