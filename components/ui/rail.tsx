"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { Icon } from "./icon";

/** A sideways list. Touch scrolls it; a mouse gets arrows when there is more. */
export function Rail({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  useEffect(() => {
    const rail = ref.current;
    if (!rail) return;
    const measure = () => {
      const left = rail.scrollLeft > 8;
      const right = rail.scrollLeft + rail.clientWidth < rail.scrollWidth - 8;
      setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    rail.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      rail.removeEventListener("scroll", measure);
    };
  }, []);

  const scroll = (direction: 1 | -1) =>
    ref.current?.scrollBy({
      left: direction * ref.current.clientWidth * 0.85,
      behavior: "smooth",
    });

  return (
    <div className="relative">
      <ul ref={ref} aria-label={label} className="rail -mx-4 scroll-px-4 px-4 md:-mx-8 md:scroll-px-8 md:px-8">
        {children}
      </ul>
      {/* Extra for mouse users. The keyboard reaches every card with Tab. */}
      {(["left", "right"] as const).map((side) =>
        more[side] ? (
          <button
            key={side}
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => scroll(side === "left" ? -1 : 1)}
            className={`absolute top-[calc(50%-2.5rem)] hidden h-20 w-10 place-items-center rounded-card bg-ink-950/90 text-fg transition-colors hover:bg-ink-700 pointer-fine:grid ${side === "left" ? "-left-4 md:-left-5" : "-right-4 md:-right-5"}`}
          >
            <Icon name={side} />
          </button>
        ) : null,
      )}
    </div>
  );
}
