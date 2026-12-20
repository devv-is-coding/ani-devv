/** The genres this site uses, whatever a provider calls them. */
export const GENRES = [
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Ecchi",
  "Fantasy",
  "Horror",
  "Mahou Shoujo",
  "Mecha",
  "Music",
  "Mystery",
  "Psychological",
  "Romance",
  "Sci-Fi",
  "Slice of Life",
  "Sports",
  "Supernatural",
  "Thriller",
] as const;

/** Other names for the same genre, in lower case. */
const ALIASES: Record<string, string> = {
  "science fiction": "Sci-Fi",
  "science-fiction": "Sci-Fi",
  "sci fi": "Sci-Fi",
  "magical girl": "Mahou Shoujo",
  "magical girls": "Mahou Shoujo",
  "slice-of-life": "Slice of Life",
  suspense: "Thriller",
  "piloted robot": "Mecha",
  "super robot": "Mecha",
};
for (const genre of GENRES) ALIASES[genre.toLowerCase()] = genre;

/** Known genres only, each once, in the site's order. */
export function toGenres(names: Array<string | null | undefined>): string[] {
  const found = new Set(names.map((name) => ALIASES[name?.trim().toLowerCase() ?? ""]));
  return GENRES.filter((genre) => found.has(genre));
}
