import { notFound } from "next/navigation";

import { getAnimeById } from ".";
import type { AnimeDetail } from "./types";

/** A positive whole number from the URL, or a 404. */
export function parsePositive(raw: string): number {
  const value = /^\d{1,9}$/.test(raw) ? Number(raw) : 0;
  if (value <= 0) notFound();
  return value;
}

/** A title for a page. One that doesn't exist becomes a 404, not an error. */
export async function loadAnime(rawId: string): Promise<AnimeDetail> {
  const anime = await getAnimeById(parsePositive(rawId));
  if (!anime) notFound();
  return anime;
}
