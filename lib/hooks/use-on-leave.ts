"use client";

import { useEffectEvent, useLayoutEffect } from "react";
import { flushSync } from "react-dom";

/**
 * Runs when the visitor leaves the page this is on, however they do it: a link, back
 * and forward, or another website.
 *
 * Unmounting isn't enough. Next.js keeps the last few pages in the document, only
 * hidden, and the browser keeps whole websites the same way. A frame or a video in
 * them goes on playing, so whatever plays has to be taken out here.
 */
export function useOnLeave(leave: () => void) {
  const onLeave = useEffectEvent(leave);

  useLayoutEffect(() => {
    // In development React takes effects off and puts them back at once, to test them.
    // Nobody has left then.
    let here = false;
    const timer = setTimeout(() => {
      here = true;
    });
    // The page is frozen right after this event, so the change can't wait.
    const onPageHide = () => flushSync(onLeave);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", onPageHide);
      if (here) onLeave();
    };
  }, []);
}
