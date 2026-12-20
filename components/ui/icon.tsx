/** One set of line icons, drawn on a 24px grid. Always decorative. */
const PATHS = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 4 4",
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4Z",
  grid: "M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z",
  calendar: "M4 6h16v14H4ZM4 10h16M8 3v4M16 3v4",
  bookmark: "M6 4h12v16l-6-4.5L6 20Z",
  heart: "M12 20S4 15 4 9.2A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.2C20 15 12 20 12 20Z",
  user: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4.5 20a7.5 7.5 0 0 1 15 0",
  settings:
    "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM9 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z",
  play: "M8 5.5v13l10.5-6.5Z",
  pause: "M8 5v14M16 5v14",
  previous: "M18 6v12l-9-6ZM6 6v12",
  next: "M6 6v12l9-6ZM18 6v12",
  back10: "M4 5v5h5M4.6 10A8 8 0 1 1 4 14",
  forward10: "M20 5v5h-5M19.4 10A8 8 0 1 0 20 14",
  volume: "M4 10v4h4l5 4V6L8 10ZM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11",
  muted: "M4 10v4h4l5 4V6L8 10ZM17 10l4 4M21 10l-4 4",
  captions: "M3 5h18v14H3ZM10.5 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3",
  fullscreen: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  exitFullscreen: "M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5",
  pictureInPicture: "M3 5h18v14H3ZM12 12h6v4h-6Z",
  check: "m5 12.5 4.5 4.5L19 7.5",
  plus: "M12 5v14M5 12h14",
  close: "m6 6 12 12M18 6 6 18",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  edit: "M4 20h4L19 9l-4-4L4 16Z",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  left: "m15 5-7 7 7 7",
  right: "m9 5 7 7-7 7",
  filter: "M4 6h16M7 12h10M10 18h4",
  image: "M4 5h16v14H4ZM4 16l4.5-4.5 4 4L15 13l5 5M15.5 8.5h.01",
  clock: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8v4.5l3 2",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
} as const;

export type IconName = keyof typeof PATHS;

const SOLID: ReadonlySet<IconName> = new Set(["play"]);

export function Icon({
  name,
  className = "size-5",
  filled = SOLID.has(name),
}: {
  name: IconName;
  className?: string;
  filled?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
