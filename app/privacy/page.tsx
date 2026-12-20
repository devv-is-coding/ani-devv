import type { Metadata } from "next";

import { LegalLink, LegalPage, LegalSection } from "@/components/legal/legal-page";
import { supabaseConfig } from "@/lib/supabase/config";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What this site stores about you, where, and how to remove it.",
  alternates: { canonical: "/privacy" },
};

// Every statement here describes what the code does. Change them together.
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" updated="20 December 2026">
      <LegalSection title="In short">
        <p>
          You can use this site without an account, except for My List. There is no advertising network and no analytics
          on it, and nothing follows you to other sites.
        </p>
      </LegalSection>

      <LegalSection title="Without an account">
        <p>
          Your list, history, collections and playback settings are kept in your own browser, in its
          local storage. They are not sent to us. Your browser only sends this:
        </p>
        <ul>
          <li>
            To keep saved titles up to date, your browser asks this site for their current details by
            number. Suggestions work the same way, from up to five titles on your list.
          </li>
          <li>
            An open page asks this site every few minutes whether something new came out. On a
            title&apos;s own page that includes the title&apos;s number.
          </li>
          <li>If a page breaks, your browser sends a short error report. See below.</li>
        </ul>
        <p>
          To remove everything, use <strong>Remove saved data</strong> in Settings, or clear this
          site&apos;s data in your browser.
        </p>
      </LegalSection>

      {supabaseConfig ? (
        <LegalSection title="With an account">
          <p>
            Accounts are stored with <LegalLink href="https://supabase.com/privacy">Supabase</LegalLink>
            , which keeps:
          </p>
          <ul>
            <li>your email address, display name and a protected form of your password</li>
            <li>your list, favorites, collections, watch history and playback settings</li>
            <li>the technical records it needs for signing in, such as times and IP addresses</li>
          </ul>
          <p>
            The database lets each member read and change only their own records. You can download a
            copy of your data, or delete your account and everything in it, in Settings. Copies in
            the provider&apos;s backups disappear when those backups expire.
          </p>
          <p>
            If a change can&apos;t be saved, it stays in your browser until it can, even after you
            sign out.
          </p>
        </LegalSection>
      ) : null}

      <LegalSection title="Cookies and browser storage">
        <ul>
          <li>
            <strong>Sign-in cookies</strong> whose names start with <code>sb-</code> keep you signed
            in. They are set only when you use an account.
          </li>
          <li>
            <strong>Local storage</strong> entries that start with <code>anidevv:</code> hold your
            list and settings as described above.
          </li>
        </ul>
        <p>
          Both are needed for what you asked the site to do. There are no advertising or analytics
          cookies. If that changes, nothing of the kind loads before you agree to it.
        </p>
      </LegalSection>

      <LegalSection title="What the server sees">
        <ul>
          <li>
            Like every website, the server receives your IP address. We turn it into a code to count
            requests for about a minute, which stops one visitor from using up everyone&apos;s
            share. The address itself isn&apos;t stored for this. The company that hosts the site may
            keep its own logs.
          </li>
          <li>
            Error reports hold the message, the time and which part of the site failed. We remove
            email addresses and sign-in codes from them, and add nothing that says who you are.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Other services">
        <ul>
          <li>
            <strong>Anime details</strong> come from our own database, kept at{" "}
            <LegalLink href="https://supabase.com/privacy">Supabase</LegalLink>, and searches are
            answered there. While it can&apos;t be reached, our server asks{" "}
            <LegalLink href="https://kitsu.app/terms">Kitsu</LegalLink> instead. Kitsu then receives
            the words you search for, without anything about you.
          </li>
          <li>
            <strong>Covers and banners</strong> are stored by Kitsu, MyAnimeList and the other sites
            named on the <LegalLink href="/copyright">Copyright page</LegalLink>. Our server fetches
            them, so those sites don&apos;t see you.
          </li>
          <li>
            <strong>Episodes</strong> that play here are sent to you by the host that stores the
            video, which sees your IP address. Links to streaming services lead to their own sites.
          </li>
        </ul>
      </LegalSection>
    </LegalPage>
  );
}
