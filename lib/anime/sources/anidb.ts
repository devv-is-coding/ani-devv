import { createProvider } from "./http";
import type { EpisodeRecord } from "./kitsu";
import { artwork, episodeNumber, parseDate } from "./normalize";
import type { AnimeRecord } from "./record";

/**
 * AniDB's HTTP API, https://wiki.anidb.net/HTTP_API_Definition.
 *
 * Off until `ANIDB_CLIENT` and `ANIDB_CLIENT_VERSION` name a client you
 * registered with AniDB: they require one. Their rules: at most one request every
 * two seconds, never the same title twice a day, and no bulk downloading. They
 * ban addresses that don't keep to it, so this is asked for a few titles per run
 * and only for what the others lack.
 */
const client = () => {
  const name = process.env.ANIDB_CLIENT;
  const version = Number(process.env.ANIDB_CLIENT_VERSION);
  return name && Number.isInteger(version) && version > 0 ? { name, version } : null;
};
export const anidbEnabled = () => client() !== null;

export const anidb = createProvider({
  name: "anidb",
  // One every four seconds: twice as slow as they ask for.
  rule: { limit: 16, burst: 1, windowMs: 60_000 },
  attempts: 1,
  maxWaitMs: 60_000,
});

const unescapeXml = (text: string) =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#0?39;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
const tag = (xml: string, name: string) =>
  new RegExp(`<${name}(?:\\s[^>]*)?>([^<]*)</${name}>`).exec(xml)?.[1] ?? null;
const block = (xml: string, name: string) =>
  new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml)?.[1] ?? "";

function titles(xml: string) {
  return [...xml.matchAll(/<title\s([^>]*)>([^<]*)<\/title>/g)].map(([, attributes, value]) => ({
    language: /xml:lang="([^"]*)"/.exec(attributes)?.[1] ?? "",
    type: /type="([^"]*)"/.exec(attributes)?.[1] ?? "",
    value: unescapeXml(value),
  }));
}

/** Null when the answer isn't a title: AniDB sends errors as `<error>` with a 200. */
export function parseAnidb(
  xml: string,
  at: string,
): { record: AnimeRecord; episodes: EpisodeRecord[] } | null {
  const root = /<anime\s([^>]*)>/.exec(xml);
  const id = Number(/(?:^|\s)id="(\d+)"/.exec(root?.[1] ?? "")?.[1]);
  if (!root || !id) return null;
  const names = titles(block(xml, "titles"));
  const official = (language: string) =>
    names.find((t) => t.language === language && (t.type === "official" || t.type === "main"))?.value;

  const episodes = [...block(xml, "episodes").matchAll(/<episode\s[^>]*>([\s\S]*?)<\/episode>/g)]
    .flatMap(([, body]): EpisodeRecord[] => {
      // Type 1 is a regular episode. Specials and credits have letters in front.
      const number = episodeNumber(Number(/<epno type="1">(\d+)<\/epno>/.exec(body)?.[1]));
      if (number === null) return [];
      const english = titles(body).find((t) => t.language === "en")?.value;
      return [{
        number,
        title: english && !/^episode \d+$/i.test(english) ? english : null,
        aired: tag(body, "airdate"),
      }];
    })
    .sort((a, b) => a.number - b.number);

  const picture = tag(xml, "picture")?.trim();
  const cover = artwork(picture && /^\w+\.\w+$/.test(picture) ? `https://cdn.anidb.net/images/main/${picture}` : null);
  return {
    record: {
      provider: "anidb",
      ids: { anidb: id },
      at,
      adult: /restricted="true"/.test(root[1]),
      fields: {
        romaji: names.find((t) => t.type === "main")?.value,
        english: official("en"),
        native: official("ja") ?? official("zh-Hans") ?? official("ko"),
        synonyms: names.filter((t) => t.type === "synonym").map((t) => t.value),
        cover,
        coverLarge: cover,
        startDate: parseDate(tag(xml, "startdate")),
        endDate: parseDate(tag(xml, "enddate")),
      },
    },
    episodes,
  };
}

export async function anidbAnime(id: number) {
  const { name, version } = client()!;
  const response = await anidb.send(
    "http://api.anidb.net:9001/httpapi?request=anime&protover=1" +
      `&client=${encodeURIComponent(name)}&clientver=${version}&aid=${id}`,
    { headers: { Accept: "application/xml" } },
  );
  const xml = await response.text();
  const error = /<error[^>]*>([^<]*)</.exec(xml)?.[1];
  // A ban lasts about a day, and asking on makes it longer. The sync stops here.
  if (error) throw new Error(`anidb refused: ${error.slice(0, 80)}`);
  return parseAnidb(xml, new Date().toISOString());
}
