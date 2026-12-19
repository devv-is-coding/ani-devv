import type { Metadata } from "next";

import { LegalLink, LegalPage, LegalSection } from "@/components/legal/legal-page";

export const metadata: Metadata = {
  title: "Copyright",
  description: "Who owns the artwork and trailers shown here, and where they come from.",
  alternates: { canonical: "/copyright" },
};

export default function CopyrightPage() {
  return (
    <LegalPage title="Copyright" updated="19 December 2026">
      <LegalSection title="Who owns what">
        <p>
          Anime titles, artwork, logos and trailers belong to the studios, publishers and other
          owners behind each show. They appear here so you can recognize a title. This site
          doesn&apos;t own them and isn&apos;t connected to their owners.
        </p>
      </LegalSection>

      <LegalSection title="Where it comes from">
        <ul>
          <li>
            <strong>Titles, descriptions and artwork</strong> come from{" "}
            <LegalLink href="https://anilist.co">AniList</LegalLink>.
          </li>
          <li>
            <strong>Trailers</strong> play from YouTube, where the channel that published them
            controls them.
          </li>
          <li>
            <strong>Watch links</strong> lead to the services that AniList lists for a title. Each
            service has its own terms.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="If something shouldn't be here">
        <p>Go to the place it comes from, because a change there reaches this site too:</p>
        <ul>
          <li>
            <strong>Artwork or details:</strong> ask AniList to change or remove them.
          </li>
          <li>
            <strong>Trailers:</strong> open the video on YouTube and use its report option.
          </li>
        </ul>
        <p>This site keeps copies to load faster, so a change can take a while to show.</p>
      </LegalSection>
    </LegalPage>
  );
}
