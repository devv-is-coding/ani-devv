import Image from "next/image";

import { Icon } from "@/components/ui/icon";
import type { StreamingLink } from "@/lib/anime/types";

/**
 * Outbound links to services that legally carry this title. A service without an
 * icon shows its first letter.
 */
export function WatchLinks({ links }: { links: StreamingLink[] }) {
  if (links.length === 0) {
    return (
      <p className="text-sm text-fg-subtle">
        No streaming services are listed for this title yet.
      </p>
    );
  }

  return (
    <ul>
      {links.map((link) => (
        <li key={link.id} className="border-t border-ink-800">
          <a
            href={link.url}
            target="_blank"
            // noreferrer also covers the window.opener risk in older browsers.
            rel="noopener noreferrer"
            className="group flex min-h-12 items-center gap-3 py-2 text-sm"
          >
            <span
              aria-hidden="true"
              className="relative grid size-6 shrink-0 place-items-center overflow-hidden rounded-sm bg-ink-700 text-xs font-bold text-fg-muted"
              style={link.color ? { backgroundColor: link.color } : undefined}
            >
              {link.iconUrl ? (
                <Image src={link.iconUrl} alt="" width={24} height={24} className="size-6 object-contain" />
              ) : (
                link.site[0]
              )}
            </span>
            <span className="min-w-0 grow">
              <span className="block truncate font-semibold group-hover:text-sakura-400">
                {link.site}
              </span>
              {link.note ? (
                <span className="block truncate text-xs text-fg-subtle">{link.note}</span>
              ) : null}
            </span>
            <Icon name="external" className="size-4 text-fg-subtle" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
