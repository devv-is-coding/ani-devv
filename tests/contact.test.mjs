/** The address visitors can write to. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { loadApp } from "./load-app.mjs";

const contact = async (NEXT_PUBLIC_CONTACT_EMAIL) => {
  const { Contact } = await loadApp("components/ui/contact.tsx", { env: { NEXT_PUBLIC_CONTACT_EMAIL } });
  return renderToStaticMarkup(createElement(Contact, null, "Write to"));
};

test("the address can be read and pressed", async () => {
  const html = await contact(" help@example.com ");
  assert.match(html, /href="mailto:help@example\.com"/);
  assert.match(html, />help@example\.com</);
});

test("nothing is shown without a usable address", async () => {
  for (const value of [undefined, "", "not an address", "a@b", "a@example.com?bcc=x@example.com"]) {
    assert.equal(await contact(value), "");
  }
});
