import type { Metadata } from "next";

import { LegalLink, LegalPage, LegalSection } from "@/components/legal/legal-page";

export const metadata: Metadata = {
  title: "Copyright",
  description: "Who owns the artwork and trailers shown here, and where they come from.",
  alternates: { canonical: "/copyright" },
};

export default function CopyrightPage() {
  return (
    <LegalPage title="Copyright" updated="20 December 2026">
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
            <strong>The list of anime</strong>, with titles, studios and scores, contains
            information from{" "}
            <LegalLink href="https://github.com/cedya77/anime-offline-database">
              anime-offline-database
            </LegalLink>
            , started by{" "}
            <LegalLink href="https://github.com/manami-project/anime-offline-database">
              manami-project
            </LegalLink>
            , which is made available under the{" "}
            <LegalLink href="https://opendatacommons.org/licenses/odbl/1-0/">
              Open Database License
            </LegalLink>
            .
          </li>
          <li>
            <strong>Descriptions, genres, covers, banners and watch links</strong> come mostly from{" "}
            <LegalLink href="https://kitsu.app">Kitsu</LegalLink>. Many covers come from{" "}
            <LegalLink href="https://myanimelist.net">MyAnimeList</LegalLink>, and a few from
            AniDB, aniSearch, Anime News Network, LiveChart, Simkl or TVmaze.
          </li>
          <li>
            <strong>Airing times</strong> and some episode names come from{" "}
            <LegalLink href="https://www.tvmaze.com">TVmaze</LegalLink>, under{" "}
            <LegalLink href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</LegalLink>
            . We match its shows to our titles and leave out what we can&apos;t match.
          </li>
          <li>
            <strong>Trending</strong> is worked out by this site from how many people follow a title
            on Kitsu. So are the suggestions, from the tags that titles share.
          </li>
          <li>
            <strong>Trailers</strong> play from YouTube, where the channel that published them
            controls them.
          </li>
          <li>
            <strong>Watch links</strong> lead to streaming services. Each has its own terms.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="If something shouldn't be here">
        <p>Go to the place it comes from, because a change there reaches this site too:</p>
        <ul>
          <li>
            <strong>Artwork or details:</strong> ask the site it comes from, named above, to
            change or remove them.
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
