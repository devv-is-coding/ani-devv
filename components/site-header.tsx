import Link from "next/link";

import { SearchBar } from "./search-bar";

export function SiteHeader() {
  return (
    <header className="glass sticky top-0 z-50 border-x-0 border-t-0">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:gap-6">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2"
          aria-label="anidevv — home"
        >
          <span
            aria-hidden="true"
            className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-sakura-500 to-iris-500 font-display text-sm font-black text-white shadow-glow"
          >
            A
          </span>
          <span className="font-display text-lg font-black tracking-tight">
            <span className="text-gradient">ani</span>
            <span className="text-fg-subtle">devv</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 text-sm sm:flex">
          <NavLink href="/">Discover</NavLink>
          <NavLink href="/search?sort=trending">Browse</NavLink>
        </nav>

        <div className="ml-auto w-full max-w-xs">
          <SearchBar />
        </div>
      </div>
    </header>
  );
}

function NavLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="rounded-md px-3 py-2 font-medium text-fg-muted transition-colors hover:bg-white/5 hover:text-fg"
    >
      {children}
    </Link>
  );
}
