/**
 * Where to look a title up when no service is listed for it. These open a search
 * on the service's own site. They don't say that the service has the title, so
 * the page must not claim it either.
 */
const SERVICES = [
  { site: "Crunchyroll", search: "https://www.crunchyroll.com/search?q=" },
  // Not a service itself: it lists which legal ones have a title, per country.
  { site: "JustWatch", search: "https://www.justwatch.com/us/search?q=" },
];

export const lookupLinks = (title: string) =>
  SERVICES.map(({ site, search }) => ({ site, url: search + encodeURIComponent(title) }));
