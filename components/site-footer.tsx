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
      <nav aria-label="Footer" className="shell py-8 text-sm text-fg-subtle">
        <ul className="flex flex-wrap gap-x-6 gap-y-1">
          {LINKS.map(([href, label]) => (
            <li key={href}>
              <Link href={href} className="inline-block py-1.5 hover:text-fg">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
