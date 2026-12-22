"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { AdBlockNotice } from "@/components/ads/ad-block-notice";
import { adsterraScriptUrl, type AdsterraUnit } from "@/lib/ads/adsterra";
import type { PlacementUnits } from "@/lib/ads/config";

declare global {
  interface Window {
    /** The network's script reads what to show from here. */
    atOptions?: {
      key: string;
      format: "iframe";
      height: number;
      width: number;
      params: Record<string, never>;
    };
  }
}

/** Longer than a slow phone needs. After it the space is given up. */
const TIMEOUT_MS = 10_000;
/** Tailwind's `md`. */
const WIDE = "(min-width: 48rem)";

type Outcome = "loaded" | "failed" | "blocked";

function onWidthChange(notify: () => void) {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

/** A placement's banner, in the size that fits the screen, also after it is turned. */
export function AdsterraBanner({
  units,
  className = "",
}: {
  units: PlacementUnits;
  className?: string;
}) {
  const wide = useSyncExternalStore(
    onWidthChange,
    () => window.matchMedia(WIDE).matches,
    () => null,
  );
  // The server can't know the screen, and the wrong size would count as a second ad.
  if (wide === null) return null;
  const unit = wide ? units.wide : units.narrow;
  return <Banner key={unit.key} unit={unit} className={className} />;
}

/**
 * One ad. It takes no space until the network's frame has loaded, and goes away when
 * that doesn't happen, so there is never an empty box. The slot is below the first
 * screen, so nothing that is being read moves when an ad appears.
 */
function Banner({ unit, className }: { unit: AdsterraUnit; className: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    return container ? loadAd(container, unit, setOutcome) : undefined;
  }, [unit]);

  if (outcome === "failed") return null;
  if (outcome === "blocked") return <AdBlockNotice />;
  const loaded = outcome === "loaded";

  return (
    <aside
      aria-label="Advertisement"
      aria-hidden={loaded ? undefined : true}
      // Not `display: none`: the network only fills a frame that is laid out.
      className={
        loaded
          ? `mx-auto flex w-full items-center justify-center ${className}`
          : "invisible h-0 overflow-hidden"
      }
    >
      <div
        className="flex w-full items-center justify-center overflow-hidden rounded-card"
        style={{ maxWidth: unit.width, height: unit.height }}
      >
        <div
          ref={containerRef}
          className="shrink-0"
          style={{ width: unit.width, height: unit.height }}
        />
      </div>
    </aside>
  );
}

/**
 * Puts the network's script into `container` and says once how it went. Returns what
 * takes everything out again. What the frame shows can't be seen from here, as with
 * any other website in a frame.
 */
function loadAd(
  container: HTMLElement,
  unit: AdsterraUnit,
  onOutcome: (outcome: Outcome) => void,
): () => void {
  let settled = false;

  function stopWaiting() {
    settled = true;
    window.clearTimeout(timeout);
    observer.disconnect();
  }
  function remove() {
    stopWaiting();
    container.replaceChildren();
    // A newer ad may have put its own here already.
    if (window.atOptions?.key === unit.key) delete window.atOptions;
  }
  function settle(outcome: Outcome) {
    if (settled) return;
    if (outcome === "loaded") {
      stopWaiting();
    } else {
      remove();
      console.error("Adsterra footer ad failed to load.");
    }
    onOutcome(outcome);
  }

  window.atOptions = {
    key: unit.key,
    format: "iframe",
    height: unit.height,
    width: unit.width,
    params: {},
  };
  const timeout = window.setTimeout(() => settle("failed"), TIMEOUT_MS);

  // The script adds a frame, and only a frame that got an answer has loaded.
  const observer = new MutationObserver(() => {
    const frame = container.querySelector("iframe");
    if (!frame) return;
    observer.disconnect();
    // Browsers fold up a frame that an extension blocked.
    frame.addEventListener(
      "load",
      () => settle(frame.offsetHeight === 0 ? "blocked" : "loaded"),
      { once: true },
    );
  });
  observer.observe(container, { childList: true, subtree: true });

  const script = document.createElement("script");
  script.src = adsterraScriptUrl(unit);
  script.dataset.cfasync = "false";
  script.async = false;
  // Nearly always an ad blocker, unless there is no connection at all.
  script.onerror = () => settle(navigator.onLine ? "blocked" : "failed");
  container.append(script);

  return remove;
}
