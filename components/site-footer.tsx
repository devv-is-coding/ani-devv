import Link from "next/link";

const LINKS = [
  ["/search", "Browse"],
  ["/genres", "Genres"],
  ["/schedule", "Schedule"],
  ["/search?sort=recent", "Recently added"],
  ["/library", "My List"],
  ["/history", "History"],
  ["/settings", "Settings"],
  ["/privacy", "Privacy"],
  ["/terms", "Terms"],
  ["/copyright", "Copyright"],
];

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-ink-800">
      <div className="shell grid gap-8 py-10 text-sm text-fg-subtle md:grid-cols-[1fr_auto]">
        <div className="max-w-prose space-y-3">
          <p>
            Episodes play here only from official channels and from streams this
            site has the rights to. Everything else links to the services that
            license it.
          </p>
          <p>
            Anime data from{" "}
            <a
              href="https://anilist.co"
              target="_blank"
              rel="noopener noreferrer"
              className="text-fg-muted underline underline-offset-4 hover:text-fg"
            >
              AniList<span className="sr-only"> (opens in a new tab)</span>
            </a>
            . Artwork and trademarks belong to their owners.
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="grid grid-cols-2 gap-x-10 gap-y-1">
            {LINKS.map(([href, label]) => (
              <li key={href}>
                <Link href={href} className="inline-block py-1.5 hover:text-fg">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
