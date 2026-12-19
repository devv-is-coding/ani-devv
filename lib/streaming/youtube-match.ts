/**
 * Finding one episode inside an official YouTube playlist.
 *
 * A playlist has an order, not episode numbers. Most start at episode 1, but
 * some open with a trailer and some run newest first. So we start from the
 * obvious position, read the episode number in that video's title, and move.
 */

const PATTERNS = [
  /\bepisode\s*(\d{1,4})\b/i,
  /\bep\.?\s*(\d{1,4})\b/i,
  /#\s*(\d{1,4})\b/,
  /第\s*(\d{1,4})\s*話/,
];

export function parseEpisodeNumber(title: string): number | null {
  for (const pattern of PATTERNS) {
    const match = pattern.exec(title);
    if (match) return Number(match[1]);
  }
  return null;
}

/**
 * The next playlist position to try, or null when there is nothing better.
 * `found` is the episode number read from the video at `index`.
 */
export function nextIndex(input: {
  episode: number;
  count: number;
  index: number;
  found: number | null;
  tried: ReadonlySet<number>;
}): number | null {
  const { episode, count, index, found, tried } = input;
  if (found === null || found === episode) return null;
  const candidates = [
    index + (episode - found), // oldest first, shifted by extra videos
    index - (episode - found), // newest first
  ];
  return candidates.find((i) => i >= 0 && i < count && !tried.has(i)) ?? null;
}
