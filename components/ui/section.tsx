import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Standard section wrapper: accent rule, title, optional "see all" link.
 * Every rail and grid on the site uses this so vertical rhythm stays uniform.
 */
export function Section({
  title,
  subtitle,
  href,
  hrefLabel = "See all",
  children,
}: {
  title: string;
  subtitle?: string;
  href?: string;
  hrefLabel?: string;
  children: ReactNode;
}) {
  return (
    <section className="mb-14">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div className="rule-accent">
          <h2 className="font-display text-xl font-bold tracking-tight sm:text-2xl">
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-1 text-sm text-fg-subtle">{subtitle}</p>
          ) : null}
        </div>

        {href ? (
          <Link
            href={href}
            className="shrink-0 text-sm font-medium text-fg-muted transition-colors hover:text-cyber-300"
          >
            {hrefLabel} <span aria-hidden="true">→</span>
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}
