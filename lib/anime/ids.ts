/**
 * The site's own anime ids.
 *
 * Addresses, saved lists and stream sources have always used AniList's numbers,
 * so a title that has one keeps it. They are only names now: nothing is asked of
 * AniList. A title that has none gets a number in a range of its own, made from
 * another provider's id. An id never changes once the catalog has given it out.
 */
export interface ProviderIds {
  anilist?: number | null;
  mal?: number | null;
  kitsu?: number | null;
  anidb?: number | null;
}

const RANGES = { mal: 1_000_000_000, kitsu: 1_200_000_000, anidb: 1_400_000_000 } as const;
const RANGE_SIZE = 200_000_000;

const usable = (id: number | null | undefined): id is number =>
  typeof id === "number" && Number.isInteger(id) && id > 0 && id < RANGE_SIZE;

export function internalId(ids: ProviderIds): number | null {
  if (usable(ids.anilist)) return ids.anilist;
  for (const provider of ["mal", "kitsu", "anidb"] as const) {
    const id = ids[provider];
    if (usable(id)) return RANGES[provider] + id;
  }
  return null;
}

/** What an internal id says by itself. Other ids come from the catalog. */
export function idsFrom(id: number): ProviderIds {
  if (id < RANGE_SIZE) return { anilist: id };
  for (const provider of ["mal", "kitsu", "anidb"] as const) {
    const own = id - RANGES[provider];
    if (usable(own)) return { [provider]: own };
  }
  return {};
}
