/** Shared button look, for <button> and <Link> alike. */
const BASE =
  "inline-flex items-center justify-center gap-2 rounded-card font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50";

const VARIANTS = {
  primary: "bg-sakura-500 text-ink-950 enabled:hover:bg-sakura-400 [a]:hover:bg-sakura-400",
  secondary:
    "bg-ink-800 text-fg enabled:hover:bg-ink-700 [a]:hover:bg-ink-700",
  ghost:
    "text-fg-muted enabled:hover:bg-ink-800 enabled:hover:text-fg [a]:hover:bg-ink-800 [a]:hover:text-fg",
  danger:
    "border border-danger/50 text-danger enabled:hover:bg-danger/15",
};

const SIZES = {
  sm: "min-h-9 px-3 text-sm pointer-coarse:min-h-11",
  md: "min-h-11 px-4 text-sm",
  lg: "min-h-12 px-5 text-base min-[22rem]:px-6",
  icon: "size-11",
};

export const button = (
  variant: keyof typeof VARIANTS = "secondary",
  size: keyof typeof SIZES = "md",
) => `${BASE} ${VARIANTS[variant]} ${SIZES[size]}`;
