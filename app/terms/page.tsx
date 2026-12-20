import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage, LegalSection } from "@/components/legal/legal-page";

export const metadata: Metadata = {
  title: "Terms",
  description: "The rules for using this site.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms" updated="20 December 2026">
      <LegalSection title="What this site is">
        <p>
          A free place to find anime, see when episodes air, and keep track of what you watch. By
          using it you agree to these terms.
        </p>
      </LegalSection>

      <LegalSection title="Anime data">
        <p>
          Titles, artwork, scores and airing times come from several databases, named on the{" "}
          <Link href="/copyright" className="font-semibold text-sakura-400 underline underline-offset-4">
            Copyright page
          </Link>
          . They can be wrong, late or incomplete. This site isn&apos;t part of any of them, or of
          any studio, publisher or streaming service. Names, artwork and trademarks belong to their owners.
        </p>
      </LegalSection>

      <LegalSection title="Watching">
        <p>
          Where an episode can&apos;t play here, we link to services that list it. Those services
          have their own terms and prices, and what they offer depends on where you are. A link
          doesn&apos;t promise that a title is available to you.
        </p>
      </LegalSection>

      <LegalSection title="Your account">
        <ul>
          <li>Use an email address that is yours, and keep your password to yourself.</li>
          <li>You can delete your account at any time in Settings.</li>
          <li>An account used to break these terms can be closed.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Please don't">
        <ul>
          <li>collect data from the site automatically, or try to get around its limits</li>
          <li>try to reach other people&apos;s accounts or data, or to disrupt the site</li>
          <li>use the site to break the law</li>
        </ul>
      </LegalSection>

      <LegalSection title="No guarantees">
        <p>
          This is a hobby project, offered as it is. It can change, lose data or stop at any time.
          You can download a copy of your list in Settings. Nothing here takes away rights the law
          gives you.
        </p>
      </LegalSection>

      <LegalSection title="Changes">
        <p>If these terms change, the date at the top changes too.</p>
      </LegalSection>
    </LegalPage>
  );
}
