"use client";

import { useEffect, useRef, useState } from "react";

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

export function AdsterraBanner({ className = "" }: { className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [unit, setUnit] = useState<AdsterraUnit | null>(null);
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">(
    "loading",
  );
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

    const observer = new MutationObserver((_, mutationObserver) => {
      if (settled || !container.querySelector("iframe")) return;
      settled = true;
      window.clearTimeout(timeout);
      mutationObserver.disconnect();
      setStatus("loaded");
    });
    observer.observe(container, { childList: true, subtree: true });

    const script = document.createElement("script");
    script.src = adsterraScriptUrl(unit);
    script.dataset.cfasync = "false";
    script.async = false;
    const fail = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      observer.disconnect();
      script.remove();
      container.replaceChildren();
      if (window.atOptions?.key === unit.key) delete window.atOptions;
      console.error("Adsterra footer ad failed to load.");
      setStatus("failed");
    };
    script.onerror = fail;
    timeout = window.setTimeout(fail, 10000);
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

  return (
    <aside
      aria-label="Advertisement"
      className={`mx-auto flex w-full items-center justify-center ${status === "loading" ? "invisible" : ""} ${className}`}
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
