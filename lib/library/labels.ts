import type { WatchStatus } from "./types";

export const STATUS_LABELS: Record<WatchStatus, string> = {
  watching: "Watching",
  planning: "Plan to watch",
  completed: "Completed",
  on_hold: "On hold",
  dropped: "Dropped",
};

export const STATUS_ORDER = Object.keys(STATUS_LABELS) as WatchStatus[];
