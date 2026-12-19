import type { ReactNode } from "react";

type Tone = "neutral" | "airing" | "score" | "accent";

const TONES: Record<Tone, string> = {
  neutral: "bg-ink-800/80 text-fg-muted ring-white/10",
  airing: "bg-airing/15 text-airing ring-airing/30",
  score: "bg-warn/15 text-warn ring-warn/30",
  accent: "bg-sakura-500/15 text-sakura-400 ring-sakura-500/30",
};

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
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium leading-tight ring-1 ring-inset backdrop-blur-sm ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
