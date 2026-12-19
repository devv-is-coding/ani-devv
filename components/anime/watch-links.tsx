import Image from "next/image";

import type { StreamingLink } from "@/lib/anime/types";

/**
 * Outbound links to services that legally carry this title.
 *
 * This is the product's answer to "where do I watch it" — we send people to the
 * licensor rather than hosting or embedding playback. Chips are tinted with the
 * service's own brand colour, which the provider supplies alongside the URL.
 */
export function WatchLinks({ links }: { links: StreamingLink[] }) {
  if (links.length === 0) {
    return (
      <p className="text-sm text-fg-subtle">
        No streaming services listed for this title yet.
      </p>
    );
  }

  return (
    <ul className="flex flex-wrap gap-2.5">
      {links.map((link) => (
        <li key={link.id}>
          <a
            href={link.url}
            target="_blank"
            // noreferrer also covers the window.opener risk in older browsers.
            rel="noopener noreferrer"
            className="glass group flex items-center gap-2.5 rounded-full py-2 pl-2 pr-4 transition-all duration-200 hover:-translate-y-0.5"
            style={
              link.color
                ? ({ "--accent": link.color } as React.CSSProperties)
                : undefined
            }
          >
            {link.iconUrl ? (
              <Image
                src={link.iconUrl}
                alt=""
                width={24}
                height={24}
                className="size-6 rounded-full ring-1 ring-white/10"
                style={
                  link.color ? { backgroundColor: link.color } : undefined
                }
              />
            ) : (
              <span
                className="size-6 rounded-full ring-1 ring-white/10"
                style={{ backgroundColor: link.color ?? "var(--color-ink-700)" }}
              />
            )}

            <span className="text-sm font-medium text-fg">{link.site}</span>

            <span
              aria-hidden="true"
              className="text-fg-subtle transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-cyber-300"
            >
              ↗
            </span>
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
