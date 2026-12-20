import Link from "next/link";

import { AccountMenu } from "./account-menu";
import { NavLink } from "./nav-link";
import { SearchBar } from "./search-bar";

const LINKS = [
  ["/search", "Browse"],
  ["/genres", "Genres"],
  ["/schedule", "Schedule"],
  ["/library", "My List"],
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b low:static border-ink-800 bg-ink-950">
      <div className="shell flex h-14 items-center gap-4 md:h-16 md:gap-8">
        <Link
          href="/"
          aria-label="anidevv home"
          className="flex h-full shrink-0 items-center font-display text-2xl font-extrabold tracking-tight"
        >
          ani<span className="text-sakura-500">devv</span>
        </Link>

        <nav aria-label="Main" className="hidden h-full shrink-0 items-stretch gap-5 md:flex lg:gap-6">
          {LINKS.map(([href, label]) => (
            <NavLink
              key={href}
              href={href}
              className="flex items-center whitespace-nowrap border-b-2 border-transparent pt-0.5 text-sm font-semibold text-fg-muted transition-colors hover:text-fg"
              activeClassName="border-sakura-500! text-fg!"
            >
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex w-full max-w-sm items-center gap-2">
          <SearchBar />
          <div className="hidden md:block">
            <AccountMenu />
          </div>
        </div>
      </div>
    </header>
  );
}
