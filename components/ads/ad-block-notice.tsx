"use client";

import { useState } from "react";

import { button } from "@/components/ui/button";

import { WhyAds } from "./why-ads";

const CLOSED_AT_KEY = "anidevv:ad-block-notice-closed-at";
const QUIET_MS = 30 * 24 * 60 * 60 * 1000;

function closedLately(): boolean {
  try {
    const age = Date.now() - Number(window.localStorage.getItem(CLOSED_AT_KEY));
    return age >= 0 && age < QUIET_MS;
  } catch {
    return false;
  }
}

/**
 * Asks for ads where something in the browser stopped them. Only for visitors who
 * allowed ads, and it never blocks the page. Whoever closes it isn't asked for a month.
 */
export function AdBlockNotice() {
  const [closed, setClosed] = useState(closedLately);
  if (closed) return null;

  function close() {
    try {
      window.localStorage.setItem(CLOSED_AT_KEY, String(Date.now()));
    } catch {
      // Without storage it is only closed until the next page load.
    }
    setClosed(true);
  }

  return (
    <aside
      aria-label="Ad blocker"
      className="fixed inset-x-0 bottom-[calc(3.5rem_+_env(safe-area-inset-bottom))] z-40 border border-ink-700 bg-ink-900 md:bottom-0"
    >
      <div className="shell flex flex-col gap-3 py-4 md:flex-row md:items-center md:justify-between">
        <div className="max-w-prose space-y-1 text-sm text-fg-muted">
          <h2 className="text-base font-semibold text-fg">Is your ad blocker on?</h2>
          <p className="text-fg">
            <WhyAds />
          </p>
          <p>Please turn your ad blocker off for this site, then reload the page. Thank you!</p>
        </div>
        <div className="grid w-fit shrink-0 grid-cols-2 gap-2">
          <button
            type="button"
            className={button("primary", "sm")}
            onClick={() => window.location.reload()}
          >
            Reload page
          </button>
          <button type="button" className={button("secondary", "sm")} onClick={close}>
            No thanks
          </button>
        </div>
      </div>
    </aside>
  );
}
