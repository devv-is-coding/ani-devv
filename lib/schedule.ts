/** Grouping broadcasts by the visitor's own calendar day. Pure, so it can be tested. */

export interface ScheduleDay<T> {
  /** "2026-12-19" in the visitor's time zone. */
  key: string;
  items: T[];
}

const DAY = 86_400;

// Creating a formatter is slow, and a week has hundreds of broadcasts to place.
const formatters = new Map<string, Intl.DateTimeFormat>();

function dayFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** "2026-12-19" for an instant, as seen from a time zone. */
export function dayKey(seconds: number, timeZone: string): string {
  const parts = dayFormatter(timeZone).formatToParts(new Date(seconds * 1000));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Seven days from today, each with its broadcasts in order. */
export function groupByDay<T extends { airingAt: number }>(
  items: T[],
  now: number,
  timeZone: string,
): ScheduleDay<T>[] {
  const [year, month, day] = dayKey(now, timeZone).split("-").map(Number);
  // Plain calendar arithmetic, so a clock change can't skip or repeat a day.
  const days = Array.from({ length: 7 }, (_, i): ScheduleDay<T> => ({
    key: new Date(Date.UTC(year, month - 1, day) + i * DAY * 1000).toISOString().slice(0, 10),
    items: [],
  }));
  const byKey = new Map(days.map((d) => [d.key, d]));
  for (const item of [...items].sort((a, b) => a.airingAt - b.airingAt)) {
    byKey.get(dayKey(item.airingAt, timeZone))?.items.push(item);
  }
  return days;
}
