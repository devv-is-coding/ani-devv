/**
 * Titles like a title, worked out from the tags in the offline database. A rare
 * tag that two titles share says more than a common one. Pure function.
 *
 * These are this site's own suggestions. Ones that people made, from MyAnimeList
 * through Jikan, replace them where they are known.
 */
export interface Tagged {
  id: number;
  tags: string[];
  /** Titles of the same story, which the page already lists under "Related". */
  related: number[];
  /** How well known it is, from 0 to 1. */
  weight: number;
}

const PICKS = 12;
/** A tag on more titles than this says nothing, and costs the most to compare. */
const MAX_SHARE = 0.12;

export function similarTitles(titles: Tagged[]): Map<number, number[]> {
  const byTag = new Map<string, number[]>();
  titles.forEach(({ tags }, i) => {
    for (const tag of new Set(tags)) {
      const list = byTag.get(tag);
      if (list) list.push(i);
      else byTag.set(tag, [i]);
    }
  });
  const limit = Math.max(20, titles.length * MAX_SHARE);
  const value = (tag: string) => {
    const count = byTag.get(tag)!.length;
    return count < 2 || count > limit ? 0 : Math.log(titles.length / count);
  };
  const lengths = titles.map(({ tags }) =>
    Math.sqrt([...new Set(tags)].reduce((sum, tag) => sum + value(tag) ** 2, 0)),
  );

  const result = new Map<number, number[]>();
  const scores = new Float64Array(titles.length);
  titles.forEach((title, i) => {
    const touched: number[] = [];
    for (const tag of new Set(title.tags)) {
      const worth = value(tag);
      if (worth === 0) continue;
      for (const other of byTag.get(tag)!) {
        if (scores[other] === 0) touched.push(other);
        scores[other] += worth * worth;
      }
    }
    const skip = new Set([title.id, ...title.related]);
    const picks: Array<{ id: number; score: number }> = [];
    for (const other of touched) {
      const { id, weight } = titles[other];
      const alike = scores[other] / (lengths[i] * lengths[other]);
      scores[other] = 0;
      if (skip.has(id) || alike < 0.15) continue;
      const score = alike * (0.4 + weight);
      if (picks.length === PICKS && score <= picks[PICKS - 1].score) continue;
      let at = picks.length;
      while (at > 0 && picks[at - 1].score < score) at--;
      picks.splice(at, 0, { id, score });
      if (picks.length > PICKS) picks.pop();
    }
    if (picks.length >= 3) result.set(title.id, picks.map(({ id }) => id));
  });
  return result;
}
