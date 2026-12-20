import Link from "next/link";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/ui/section";

const LINK = "font-semibold text-sakura-400 underline underline-offset-4";

/** Frame shared by the privacy, terms and copyright pages. */
export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <div className="shell">
      <PageHeader title={title}>Last changed {updated}</PageHeader>
      <div className="max-w-prose space-y-10 wrap-break-word leading-relaxed text-fg-muted [&_li]:mt-2 [&_strong]:text-fg [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </div>
    </div>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-2xl font-bold text-fg">{title}</h2>
      {children}
    </section>
  );
}

export function LegalLink({ href, children }: { href: string; children: ReactNode }) {
  if (href.startsWith("/")) {
    return (
      <Link href={href} className={LINK}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
