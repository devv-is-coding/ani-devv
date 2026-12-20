import type { ProviderIds } from "../ids";
import { createProvider, type GetOptions } from "./http";

/**
 * ARM, an open-source service that matches anime ids between sites (AGPL-3.0,
 * https://github.com/BeeeQueue/arm-server). `ARM_BASE_URL` can point at your own.
 *
 * The catalog holds the same matches, so this is only asked when the catalog
 * can't answer.
 */
const base = () =>
  (process.env.ARM_BASE_URL || "https://arm.haglund.dev/api/v2").replace(/\/$/, "");

export const arm = createProvider({
  name: "arm",
  rule: { limit: 60, burst: 10, windowMs: 60_000 },
  timeoutMs: 5_000,
  attempts: 2,
});

interface ArmIds {
  anilist?: number | null;
  myanimelist?: number | null;
  kitsu?: number | null;
  anidb?: number | null;
}

const toIds = (ids: ArmIds): ProviderIds => ({
  anilist: ids.anilist ?? null,
  mal: ids.myanimelist ?? null,
  kitsu: ids.kitsu ?? null,
  anidb: ids.anidb ?? null,
});

const NAMES = { anilist: "anilist", mal: "myanimelist", kitsu: "kitsu", anidb: "anidb" } as const;

/** In the order asked. Null where ARM has no match. */
export async function armLookup(
  site: keyof ProviderIds,
  ids: number[],
  options: GetOptions = {},
): Promise<Array<ProviderIds | null>> {
  if (ids.length === 0) return [];
  const found = await arm.json<Array<ArmIds | null>>(`${base()}/ids`, {
    ...options,
    method: "POST",
    body: ids.map((id) => ({ [NAMES[site]]: id })),
  });
  return ids.map((_, i) => (found[i] ? toIds(found[i]) : null));
}
