import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { loadApp } from "./load-app.mjs";

const { afterLink, isOwnForm, parseEmailLink } = await loadApp("lib/auth/email-link.ts");

const HASH = "pkce_0123456789abcdef0123456789abcdef";
const SITE = "https://site.test";
const link = (values) => parseEmailLink((name) => values[name]);

/** `answer` is what Supabase says. The calls it got are in `globalThis.__calls`. */
const route = (path, answer = { error: null }) => {
  globalThis.__calls = [];
  globalThis.__answer = answer;
  return loadApp(path, {
    stubs: {
      "@/lib/supabase/server": `
        const call = (name) => async (argument) => {
          globalThis.__calls.push([name, argument]);
          return globalThis.__answer;
        };
        export const serverClient = async () => ({
          auth: { verifyOtp: call("verifyOtp"), exchangeCodeForSession: call("exchangeCodeForSession") },
        });`,
    },
  });
};
const location = (response) => response.headers.get("location")?.replace(SITE, "");

async function pressButton(fields, headers = { "sec-fetch-site": "same-origin" }, answer) {
  const { POST } = await route("app/auth/verify/route.ts", answer);
  const body = new URLSearchParams(fields);
  const request = new Request(`${SITE}/auth/verify`, {
    method: "POST", body, headers: { host: "site.test", ...headers },
  });
  return POST(request);
}
async function openLink(query, answer) {
  const { GET } = await route("app/auth/callback/route.ts", answer);
  return GET({ url: `${SITE}/auth/callback${query}`, nextUrl: new URL(`${SITE}/auth/callback${query}`) });
}

test("only complete links of a known kind are accepted", () => {
  assert.deepEqual(link({ token_hash: HASH, type: "recovery" }), { tokenHash: HASH, type: "recovery" });
  for (const bad of [
    {}, { token_hash: HASH }, { token_hash: HASH, type: "magiclink" }, { token_hash: HASH, type: "toString" },
    { token_hash: "short", type: "recovery" }, { token_hash: `${HASH}"><script>`, type: "recovery" },
    { token_hash: [HASH, HASH], type: "recovery" },
  ]) assert.equal(link(bad), null);
});

test("after a link: a new password for a reset, otherwise a path on this site", () => {
  const host = "site.test";
  assert.equal(afterLink("recovery", "/library", host), "/reset-password");
  assert.equal(afterLink("email", undefined, host), "/library");
  assert.equal(afterLink("email", "/anime/1", host), "/anime/1");
  // Supabase puts the whole callback address in the email.
  assert.equal(afterLink("email", `${SITE}/auth/callback?next=%2Fanime%2F1`, host), "/anime/1");
  assert.equal(afterLink("email", "https://evil.test/auth/callback?next=/x", host), "/library");
  assert.equal(afterLink("email", `${SITE}/auth/callback?next=//evil.test`, host), "/library");
  assert.equal(afterLink("email_change", undefined, host), "/settings");
});

test("a form from another site is recognized", () => {
  const from = (headers) => isOwnForm(new Headers(headers));
  assert.equal(from({ "sec-fetch-site": "same-origin" }), true);
  assert.equal(from({ "sec-fetch-site": "cross-site", origin: SITE, host: "site.test" }), false);
  assert.equal(from({ origin: SITE, host: "site.test" }), true);
  assert.equal(from({ origin: SITE, host: "internal:3000", "x-forwarded-host": "site.test" }), true);
  for (const origin of ["https://evil.test", "null", ""]) {
    assert.equal(from({ origin, host: "site.test" }), false, origin);
  }
  assert.equal(from({ host: "site.test" }), false);
});

test("password recovery: the button uses the token and leads to the new password", async () => {
  const response = await pressButton({ token_hash: HASH, type: "recovery", next: "/library" });
  assert.equal(response.status, 303);
  assert.equal(location(response), "/reset-password");
  assert.deepEqual(globalThis.__calls, [["verifyOtp", { token_hash: HASH, type: "recovery" }]]);
});

test("an expired or used reset link leads to asking for a new one", async () => {
  const expired = { error: { status: 403, code: "otp_expired", message: "expired" } };
  const response = await pressButton({ token_hash: HASH, type: "recovery" }, undefined, expired);
  assert.equal(location(response), "/forgot-password?error=link");
  const signup = await pressButton({ token_hash: HASH, type: "signup" }, undefined, expired);
  assert.equal(location(signup), "/login?error=link");
});

test("an outage is reported and isn't blamed on the link", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  for (const status of [0, 429, 503]) {
    const down = { error: Object.assign(new Error("fetch failed"), { status }) };
    const pressed = await pressButton({ token_hash: HASH, type: "recovery" }, undefined, down);
    assert.equal(location(pressed), "/forgot-password?error=busy");
    assert.equal(location(await openLink("?code=abc&next=%2Flibrary", down)), "/login?error=busy");
  }
  assert.equal(log.mock.callCount(), 6);
});

test("another site can't press the button, and a broken form uses no token", async () => {
  const response = await pressButton(
    { token_hash: HASH, type: "email" }, { origin: "https://evil.test" },
  );
  assert.equal(response.status, 403);
  assert.deepEqual(globalThis.__calls, []);
  assert.equal(location(await pressButton({ token_hash: "x", type: "email" })), "/login?error=link");
  assert.deepEqual(globalThis.__calls, []);
});

test("opening a link with a token uses nothing up: it only shows the button", async () => {
  const response = await openLink(`?next=%2Flibrary&token_hash=${HASH}&type=recovery`);
  assert.match(location(response), /^\/auth\/confirm\?.*token_hash=pkce_/);
  assert.deepEqual(globalThis.__calls, []);
});

test("links from Supabase's own templates still work", async () => {
  assert.equal(location(await openLink("?code=abc&next=%2Freset-password")), "/reset-password");
  assert.equal(location(await openLink("?code=abc&next=https%3A%2F%2Fevil.test")), "/library");
  const expired = { error: { status: 400, message: "expired" } };
  assert.equal(
    location(await openLink("?code=abc&next=%2Freset-password", expired)), "/forgot-password?error=link",
  );
  assert.equal(location(await openLink("?error=access_denied")), "/login?error=link");
});

test("every email template links to the confirm page with a kind of link we accept", () => {
  const dir = new URL("../supabase/templates/", import.meta.url);
  const files = readdirSync(dir);
  assert.equal(files.length, 3);
  for (const file of files) {
    const html = readFileSync(new URL(file, dir), "utf8");
    const type = /auth\/confirm\?token_hash=\{\{ \.TokenHash \}\}&amp;type=(\w+)&amp;next=\{\{ \.RedirectTo \}\}/.exec(html)?.[1];
    assert.ok(link({ token_hash: HASH, type }), file);
  }
});
