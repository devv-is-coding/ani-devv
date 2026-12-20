import { notFound } from "next/navigation";

import { leavePageOut } from "@/lib/shared/page-mark";

import { getAnimeById } from ".";
import { MAX_EPISODES, type AnimeDetail } from "./types";

/** The catalog's ids are 32-bit. See ids.ts. */
const MAX_ID = 2 ** 31 - 1;

/** A whole number from 1 to `max`, written plainly. Null for anything else. */
export function readPositive(raw: string, max: number): number | null {
  if (!/^[1-9]\d{0,9}$/.test(raw)) return null;
  const value = Number(raw);
  return value <= max ? value : null;
}

/** The 404 page, which is never kept: a title can be added any day. */
function missingPage(): never {
  leavePageOut("missing");
  notFound();
}

const orNotFound = <T>(value: T | null): T => value ?? missingPage();

export const parseId = (raw: string): number => orNotFound(readPositive(raw, MAX_ID));
export const parseEpisode = (raw: string): number => orNotFound(readPositive(raw, MAX_EPISODES));

/**
 * A title for a page. One that doesn't exist, or that is for adults only,
 * becomes a 404, not an error.
 */
export async function loadAnime(rawId: string): Promise<AnimeDetail> {
  return orNotFound(await getAnimeById(parseId(rawId)));
}
