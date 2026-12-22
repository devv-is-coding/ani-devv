import Link from "next/link";
import { Suspense } from "react";

import { FooterAd } from "@/components/ads/footer-ad";
import { Contact } from "@/components/ui/contact";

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
    <div className="mt-20">
      <Suspense fallback={null}>
        <FooterAd />
      </Suspense>
      <footer className="border-t border-ink-800">
        <div className="shell pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-sm text-fg-subtle">
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-6 gap-y-1">
              {LINKS.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className="inline-flex min-h-8 items-center hover:text-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <Contact className="mt-3">Found a bug or have a question? Write to</Contact>
        </div>
      </footer>
    </div>
  );
}
