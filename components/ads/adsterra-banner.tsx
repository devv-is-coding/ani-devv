"use client";

import { useEffect, useRef, useState } from "react";

import { AdBlockNotice } from "@/components/ads/ad-block-notice";
import {
  ADSTERRA_UNITS,
  adsterraScriptUrl,
  type AdsterraUnit,
} from "@/lib/ads/adsterra";
import { PLACEMENTS } from "@/lib/ads/config";

declare global {
  interface Window {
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

/**
 * The footer's banner. It takes no space until the network's frame has loaded, and
 * goes away when that doesn't happen, so there is never an empty box. The slot is
 * below the first screen, so nothing that is being read moves when an ad appears.
 *
 * What the frame shows can't be seen from here, as with any other website in a frame.
 */
export function AdsterraBanner({ className = "" }: { className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [unit, setUnit] = useState<AdsterraUnit | null>(null);
  const [status, setStatus] = useState<"loading" | "loaded" | "failed" | "blocked">("loading");
  const { size, desktopSize } = PLACEMENTS["site-footer"];

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setUnit(
        window.matchMedia("(min-width: 48rem)").matches
          ? ADSTERRA_UNITS.desktop
          : ADSTERRA_UNITS.mobile,
      );
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!unit || !container) return;

    let timeout = 0;
    let settled = false;
    window.atOptions = {
      key: unit.key,
      format: "iframe",
      height: unit.height,
      width: unit.width,
      params: {},
    };

    const onFrameLoad = (event: Event) => {
      if (settled) return;
      // Browsers fold up a frame that an extension blocked.
      if ((event.currentTarget as HTMLIFrameElement).offsetHeight === 0) return fail("blocked");
      settled = true;
      window.clearTimeout(timeout);
      setStatus("loaded");
    };
    // The script adds a frame, and only a frame that got an answer has loaded.
    const observer = new MutationObserver((_, mutationObserver) => {
      const frame = container.querySelector("iframe");
      if (!frame) return;
      mutationObserver.disconnect();
      frame.addEventListener("load", onFrameLoad, { once: true });
    });
    observer.observe(container, { childList: true, subtree: true });

    const script = document.createElement("script");
    script.src = adsterraScriptUrl(unit);
    script.dataset.cfasync = "false";
    script.async = false;
    const fail = (reason: "failed" | "blocked") => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      observer.disconnect();
      script.remove();
      container.replaceChildren();
      if (window.atOptions?.key === unit.key) delete window.atOptions;
      console.error("Adsterra footer ad failed to load.");
      setStatus(reason);
    };
    // Nearly always an ad blocker, unless there is no connection at all.
    script.onerror = () => fail(navigator.onLine ? "blocked" : "failed");
    timeout = window.setTimeout(() => fail("failed"), TIMEOUT_MS);
    container.append(script);

    return () => {
      window.clearTimeout(timeout);
      observer.disconnect();
      container.replaceChildren();
      script.remove();
      if (window.atOptions?.key === unit.key) delete window.atOptions;
    };
  }, [unit]);

  if (status === "failed") return null;
  if (status === "blocked") return <AdBlockNotice />;
  const loaded = status === "loaded";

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
      style={
        {
          "--slot-h": `${size.height}px`,
          "--slot-h-md": `${(desktopSize ?? size).height}px`,
        } as React.CSSProperties
      }
    >
      <div
        className="flex h-(--slot-h) w-full max-w-full items-center justify-center overflow-hidden rounded-card md:h-(--slot-h-md)"
        style={{ maxWidth: (desktopSize ?? size).width }}
      >
        <div
          ref={containerRef}
          className="shrink-0"
          style={unit ? { width: unit.width, height: unit.height } : undefined}
        />
      </div>
    </aside>
  );
}
