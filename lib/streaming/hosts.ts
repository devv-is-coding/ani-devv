/**
 * Other sites whose player pages may be shown in an iframe. The same list feeds
 * the Content-Security-Policy header, so the browser enforces it too.
 *
 * Addresses are always built here from checked ids. Nothing a visitor types is
 * ever used as a host, and the server never requests a stream itself.
 */
// const DEVELOPMENT_ONLY = ["api.aniflow.cc"];

// export const EMBED_HOSTS: readonly string[] =
//   process.env.NODE_ENV === "production" ? [] : DEVELOPMENT_ONLY;

export const EMBED_HOSTS: readonly string[] = ["api.aniflow.cc"];

/** Trailers play from YouTube's no-cookie host. */
export const FRAME_HOSTS: readonly string[] = ["www.youtube-nocookie.com", ...EMBED_HOSTS];

/** A plain https address, without a login or an unusual port hidden in it. */
export function isHttpsUrl(value: string): boolean {
  const url = URL.parse(value);
  return url?.protocol === "https:" && !url.username && !url.password && !url.port;
}

export const isAllowedEmbed = (value: string): boolean =>
  isHttpsUrl(value) && EMBED_HOSTS.includes(new URL(value).host);
