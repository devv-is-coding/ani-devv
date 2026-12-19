import type { ReactNode } from "react";

type Tone = "neutral" | "airing" | "accent";

const TONES: Record<Tone, string> = {
  neutral: "bg-ink-800 text-fg-muted",
  airing: "bg-airing/15 text-airing",
  accent: "bg-sakura-500/15 text-sakura-400",
};

/** A small state label. Use it for state, not decoration. */
export function Badge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-sm px-1.5 py-0.5 text-xs font-semibold leading-tight ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
