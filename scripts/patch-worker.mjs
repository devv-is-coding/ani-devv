import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Part of `npm run cf:build`: stops requests on Cloudflare from waiting for each other.
 *
 * When two requests need the same thing, Next.js loads it once and lets the second wait for
 * the first. All titles share one page frame, so that happens often. On Workers everything a
 * request started stops when it ends. If the first one is cut off, its answer never comes and
 * its place in the list is never freed, so every title after it fails with "This promise was
 * created by a request that has since ended", until Cloudflare starts a new copy of the site.
 *
 * So each request loads it itself. OpenNext does the same for `use cache`, but not for this:
 * https://github.com/opennextjs/opennextjs-cloudflare/issues/1464. After an upgrade of
 * OpenNext, check whether this can go.
 */
const WORKER = fileURLToPath(new URL("../.open-next/server-functions/default/handler.mjs", import.meta.url));

/** `const pending = this.pending.get(key); if (pending) return pending;`, minified or not. */
const JOIN = /(?:let|const|var) ([\w$]+)\s*=\s*this\.pending\.get\([\w$]+\);\s*if\s*\(\1\)\s*return \1;/g;

/** @param {string} source */
export function letRequestsWorkAlone(source) {
  let changed = 0;
  const code = source.replace(JOIN, () => (changed++, ""));
  // Better no deploy than one that brings the fault back unnoticed.
  if (!/this\.pending\s*=\s*new Map/.test(source) || code.includes("this.pending.get(")) {
    throw new Error("patch-worker: Next.js's Batcher has changed. See scripts/patch-worker.mjs.");
  }
  return { code, changed };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, changed } = letRequestsWorkAlone(readFileSync(WORKER, "utf8"));
  writeFileSync(WORKER, code);
  console.log(`Requests no longer wait for each other (${changed} places changed).`);
}
