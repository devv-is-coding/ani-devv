import type { ReactNode } from "react";

import { PageHeader } from "@/components/ui/section";
import { CONTACT_EMAIL, OPERATOR_NAME } from "@/lib/site";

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
      <div className="max-w-prose space-y-10 leading-relaxed text-fg-muted [&_li]:mt-2 [&_strong]:text-fg [&_ul]:list-disc [&_ul]:pl-5">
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

/** Who runs the site, or an honest note that this hasn't been filled in. */
export function Contact() {
  return (
    <p>
      {OPERATOR_NAME ? `This site is run by ${OPERATOR_NAME}. ` : ""}
      {CONTACT_EMAIL ? (
        <>
          Write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className={LINK}>
            {CONTACT_EMAIL}
          </a>
          .
        </>
      ) : (
        "The person running this site hasn't published a contact address yet."
      )}
    </p>
  );
}

export function LegalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
