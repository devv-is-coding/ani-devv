import Link from "next/link";
import type { ReactNode } from "react";

import { Icon } from "./icon";

/**
 * Standard section wrapper: title, optional note and "see all" link. Every
 * rail and grid uses this so vertical rhythm stays uniform.
 */
export function Section({
  title,
  subtitle,
  href,
  hrefLabel = "See all",
  className = "",
  offscreen = false,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  href?: string;
  hrefLabel?: string;
  className?: string;
  /** For sections far down a long page: laid out only when the visitor gets near. */
  offscreen?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`mt-14 sm:mt-16 ${offscreen ? "offscreen" : ""} ${className}`}>
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <h2 className="text-2xl font-bold">{title}</h2>
          {subtitle ? <p className="text-sm text-fg-subtle">{subtitle}</p> : null}
        </div>
        {href ? (
          <Link
            href={href}
            className="-my-2 inline-flex shrink-0 items-center gap-0.5 py-2 text-sm pointer-coarse:min-h-11 font-semibold text-fg-muted transition-colors hover:text-sakura-400"
          >
            {hrefLabel}
            <span className="sr-only">: {title}</span>
            <Icon name="right" className="size-4" />
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/** Page title block used by every page without its own artwork header. */
export function PageHeader({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="pb-6 pt-8 sm:pt-12">
      <h1 className="text-4xl font-bold sm:text-5xl">{title}</h1>
      {children ? (
        <div className="mt-2 max-w-prose text-fg-muted">{children}</div>
      ) : null}
    </div>
  );
}

/** What to show when there is nothing to show, with a way forward. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-card bg-ink-900 px-6 py-14 text-center">
      <p className="font-display text-xl font-bold">{title}</p>
      {children ? (
        <p className="mx-auto mt-2 max-w-md text-sm text-fg-muted">{children}</p>
      ) : null}
      {action ? <div className="mt-6 flex justify-center gap-3">{action}</div> : null}
    </div>
  );
}
