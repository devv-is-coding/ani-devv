import type { PlayableSource } from "./types";

/**
 * Sources as the page may show them: numbered, without the name of who supplies them.
 * Everything given to the player ends up in the page's code, so names are taken out
 * here and not in the player. A notice is written for visitors, so it stays.
 */
export const forPlayer = (sources: PlayableSource[]): PlayableSource[] =>
  sources.map((source, index) => ({
    ...source,
    id: `source-${index + 1}`,
    provider: "stream",
    label: `Option ${index + 1}`,
  }));
