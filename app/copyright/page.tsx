import type { Metadata } from "next";

import { Contact, LegalPage, LegalSection } from "@/components/legal/legal-page";

export const metadata: Metadata = {
  title: "Copyright",
  description: "How to ask for something to be taken down.",
  alternates: { canonical: "/copyright" },
};

export default function CopyrightPage() {
  return (
    <LegalPage title="Copyright" updated="19 December 2026">
      <LegalSection title="What is shown here">
        <p>
          Anime titles, artwork and trailers belong to their owners, and are shown to identify each
          title. Trailers play from YouTube. Links to episodes lead to the services that AniList
          lists for a title.
        </p>
      </LegalSection>

      <LegalSection title="Ask for a takedown">
        <p>If something here uses your work without permission, send us:</p>
        <ul>
          <li>which work it is, and that you own it or act for the owner</li>
          <li>the address of each page on this site where it appears</li>
          <li>your name and how to reach you</li>
          <li>
            a statement that you believe in good faith that the use isn&apos;t allowed, and that what
            you wrote is accurate
          </li>
        </ul>
        <Contact />
      </LegalSection>

      <LegalSection title="If your content was removed by mistake">
        <p>Write to the same address, say what was removed, and explain why it may be shown.</p>
      </LegalSection>
    </LegalPage>
  );
}
