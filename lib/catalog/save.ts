import { internalId, type ProviderIds } from "@/lib/anime/ids";
import { armLookup } from "@/lib/anime/sources/arm";
import { applyRecord, isComplete, type AnimeRecord, type CatalogRow } from "@/lib/anime/sources/record";

import type { CatalogStore, HiddenIdRow, HiddenRow, IdRow } from "./store";

/**
 * Finding which catalog title a provider's answer is about, and merging it in.
 *
 * Titles are matched by id only. Two different anime can have the same name.
 */
export const BATCH = 100;

export const chunks = <T>(items: T[], size = BATCH): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

const SITES = ["mal", "kitsu", "anidb"] as const;
type Site = (typeof SITES)[number];

/** Which site an answer's own id belongs to. Its other ids are only links. */
const OWN: Partial<Record<AnimeRecord["provider"], Site>> = { kitsu: "kitsu", jikan: "mal", anidb: "anidb" };

export class IdIndex {
  private readonly rows = new Map<number, IdRow>();
  private readonly by: Record<Site, Map<number, number>> = { mal: new Map(), kitsu: new Map(), anidb: new Map() };
  /** Titles for adults only. Ones that were deleted aren't in here: see `saveRecords`. */
  private readonly hidden = { id: new Set<number>(), mal: new Set<number>(), kitsu: new Set<number>(), anidb: new Set<number>() };

  constructor(titles: Iterable<IdRow>, hidden: Iterable<HiddenIdRow>) {
    for (const row of titles) this.add(row);
    for (const row of hidden) this.hide(row);
  }

  add([id, ...ids]: IdRow) {
    this.rows.set(id, [id, ...ids]);
    SITES.forEach((site, i) => {
      const value = ids[i];
      if (value && !this.by[site].has(value)) this.by[site].set(value, id);
    });
  }

  hide([id, mal, kitsu, anidb, deleted = false]: HiddenIdRow) {
    if (deleted) return;
    const ids = [mal, kitsu, anidb];
    this.hidden.id.add(id);
    SITES.forEach((site, i) => ids[i] && this.hidden[site].add(ids[i]));
  }

  remove([id, ...ids]: IdRow) {
    this.rows.delete(id);
    SITES.forEach((site, i) => {
      const value = ids[i];
      if (value && this.by[site].get(value) === id) this.by[site].delete(value);
    });
  }

  has = (id: number) => this.rows.has(id);
  row = (id: number) => this.rows.get(id);
  get = (site: Site, value: number | null | undefined) =>
    value ? (this.by[site].get(value) ?? null) : null;

  isHidden(ids: ProviderIds): boolean {
    return (
      this.hidden.id.has(internalId(ids) ?? 0) || SITES.some((site) => this.hidden[site].has(ids[site] ?? 0))
    );
  }

  /**
   * The title these ids belong to. "conflict" when a link leads to a title that
   * is already another entry on the same site: one of the two is wrong, and
   * nobody can say which, so neither is touched.
   */
  resolve(ids: ProviderIds, own?: Site): number | "conflict" | null {
    const mine = own && this.get(own, ids[own]);
    if (mine) return mine;
    const id =
      (ids.anilist && this.rows.has(ids.anilist) ? ids.anilist : null) ??
      this.get("mal", ids.mal) ?? this.get("kitsu", ids.kitsu) ?? this.get("anidb", ids.anidb);
    if (id === null || !own) return id;
    const taken = this.rows.get(id)![SITES.indexOf(own) + 1];
    return taken && taken !== ids[own] ? "conflict" : id;
  }
}

/** The ids that a list of answers mentions, looked up in the catalog. */
export async function lookUp(store: CatalogStore, all: ProviderIds[]): Promise<IdIndex> {
  const pick = (key: keyof ProviderIds) => [...new Set(all.flatMap((ids) => ids[key] ?? []))];
  const own = all.flatMap((ids) => internalId(ids) ?? []);
  const { titles, hidden } = await store.find({
    id: [...new Set([...pick("anilist"), ...own])],
    mal: pick("mal"),
    kitsu: pick("kitsu"),
    anidb: pick("anidb"),
  });
  return new IdIndex(titles, hidden);
}

export interface SaveResult {
  updated: number;
  added: number;
  /** Taken out because a provider deleted them. */
  removed: number;
  /** The catalog ids, in the order of the answers. Null where it wasn't saved. */
  ids: Array<number | null>;
}

const hiddenRow = (id: number, ids: ProviderIds, reason: HiddenRow["reason"]): HiddenRow => ({
  id,
  mal_id: ids.mal ?? null,
  kitsu_id: ids.kitsu ?? null,
  anidb_id: ids.anidb ?? null,
  reason,
});

/** Whether any other provider has answered about this title under a real name. */
const knownElsewhere = ({ seen }: CatalogRow) =>
  Boolean(seen.offline ?? seen.jikan ?? seen.anidb);

export interface SaveOptions {
  /** Whether a title the catalog doesn't have may be added. */
  add?: boolean;
  /** Passed by imports that already read the whole index. */
  index?: IdIndex;
  hash?: (record: AnimeRecord) => string;
}

/**
 * Merges answers into the catalog and writes only what changed.
 *
 * A page that its provider marked as deleted takes the title out of the catalog,
 * unless another provider knows the title under a real name. Then only that page was
 * a mistake, and nothing of it is taken over. A title that was taken out comes back
 * by itself when any provider has a real answer about it.
 */
export async function saveRecords(
  store: CatalogStore,
  records: AnimeRecord[],
  { add = true, index, hash }: SaveOptions = {},
): Promise<SaveResult> {
  const result: SaveResult = { updated: 0, added: 0, removed: 0, ids: [] };
  for (const batch of chunks(records)) {
    const known = index ?? (await lookUp(store, batch.map((record) => record.ids)));
    if (!index && add) await completeIds(batch, known);

    const hide: HiddenRow[] = [];
    const deleted: HiddenRow[] = [];
    const targets = batch.map((record): number | null => {
      if (known.isHidden(record.ids)) return null;
      const found = known.resolve(record.ids, OWN[record.provider]);
      if (found === "conflict") return null;
      const id = found ?? internalId(record.ids);
      if (record.adult) {
        if (id !== null) hide.push(hiddenRow(id, record.ids, "adult"));
        return null;
      }
      if (record.deleted) {
        // Under the deleted page's own number only: its links are part of the mistake.
        const own = OWN[record.provider];
        const page = own && { [own]: record.ids[own] };
        const its = own && (known.get(own, record.ids[own]) ?? internalId(page!));
        if (its) deleted.push(hiddenRow(its, page!, "deleted"));
        return null;
      }
      return found ?? (add && id !== null && !known.has(id) ? id : null);
    });

    const existing = targets.filter((id): id is number => id !== null && known.has(id));
    const marked = deleted.filter(({ id }) => known.has(id)).map(({ id }) => id);
    const rows = new Map(
      (await store.rows([...new Set([...existing, ...marked])])).map((row) => [row.id, row]),
    );
    const real = (id: number) => rows.has(id) && knownElsewhere(rows.get(id)!);
    hide.push(...deleted.filter(({ id }) => !real(id)));
    result.removed += marked.filter((id) => !real(id)).length;
    const write = new Set<number>();
    const isNew = new Set<number>();
    const now = new Date().toISOString();
    batch.forEach((record, i) => {
      const id = targets[i];
      if (id === null) return;
      const current = rows.get(id) ?? null;
      let next = applyRecord(current, id, record);
      if (hash) {
        const value = hash(record);
        if (next.source_hash !== value) next = { ...next, source_hash: value };
      }
      if (next === current) return;
      if (!isComplete(next)) {
        targets[i] = null;
        return;
      }
      // The offline database is a file, so reading it isn't asking about a title.
      rows.set(id, record.provider === "offline" ? next : { ...next, checked_at: now });
      write.add(id);
      if (!current) isNew.add(id);
    });

    if (hide.length > 0) await store.hide(hide);
    if (write.size > 0) await store.write([...write].map((id) => rows.get(id)!));
    const same = [...existing, ...marked.filter(real)].filter((id) => !write.has(id));
    if (same.length > 0 && !hash) await store.checked([...new Set(same)]);
    for (const row of hide) {
      if (row.reason === "deleted") known.remove(known.row(row.id) ?? [row.id, null, null, null]);
      else known.hide([row.id, row.mal_id, row.kitsu_id, row.anidb_id]);
    }
    for (const id of isNew) {
      const row = rows.get(id)!;
      known.add([id, row.mal_id, row.kitsu_id, row.anidb_id]);
    }
    result.added += isNew.size;
    result.updated += write.size - isNew.size;
    result.ids.push(...targets);
  }
  return result;
}

/**
 * Asks ARM about titles the catalog doesn't know, so that a title gets the number
 * every older address and saved list would use. Without ARM it gets one of our
 * own, which works just as well here.
 */
async function completeIds(records: AnimeRecord[], known: IdIndex) {
  const unknown = records.filter(
    (record) =>
      !record.ids.anilist && !record.deleted && !known.isHidden(record.ids) &&
      known.resolve(record.ids, OWN[record.provider]) === null,
  );
  for (const site of ["kitsu", "mal"] as const) {
    const list = unknown.filter((record) => OWN[record.provider] === site && record.ids[site]);
    if (list.length === 0) continue;
    try {
      const found = await armLookup(site, list.map((record) => record.ids[site]!));
      list.forEach((record, i) => {
        for (const [key, value] of Object.entries(found[i] ?? {})) {
          if (value) record.ids[key as keyof ProviderIds] ??= value;
        }
      });
    } catch (error) {
      console.warn(`[catalog] ARM didn't answer: ${(error as Error).message}`);
    }
  }
}
