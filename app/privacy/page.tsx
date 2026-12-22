import type { Metadata } from "next";
import { Suspense } from "react";

import { AdvertisingConsentPreferences } from "@/components/ads/consent-ui";
import { LegalLink, LegalPage, LegalSection } from "@/components/legal/legal-page";
import { TURNSTILE_SITE_KEY } from "@/lib/auth/bot-check";
import { MEASURED } from "@/lib/monitoring/measure";
import { supabaseConfig } from "@/lib/supabase/config";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What this site stores about you, where, and how to remove it.",
  alternates: { canonical: "/privacy" },
};

// Every statement here describes what the code does. Change them together.
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" updated="22 December 2026">
      <LegalSection title="In short">
        <p>
          You can use this site without an account, except for My List. Adsterra
          banners load after you allow advertising, or automatically after one
          minute if you make no choice. Adult ads may appear. We do not ask for
          donations or payments.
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
          {MEASURED ? <li>Which pages are opened and how fast they load. See below.</li> : null}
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
            The <strong>advertising choice</strong> cookie, <code>ani_consent</code>, remembers
            whether you allowed or rejected ads for up to 180 days. It is HttpOnly and is not
            available to browser scripts.
          </li>
          <li>
            <strong>Local storage</strong> entries that start with <code>anidevv:</code> hold your
            list and settings as described above, including the start time for the one-minute
            advertising choice period and when you closed the notice about ad blockers, which then
            stays away for 30 days.
          </li>
        </ul>
        <p>
          The advertising script does not load while your choice is missing or rejected. If you
          make no choice, advertising is enabled after one minute. After ads are enabled, Adsterra
          may use cookies or similar storage to serve and measure them. You can reject ads below.
        </p>
        <p>
          If something in your browser stops an ad you allowed, the page notices that it didn&apos;t
          load and shows a notice. This isn&apos;t sent to us.
        </p>
      </LegalSection>

      <Suspense fallback={null}>
        <AdvertisingConsentPreferences />
      </Suspense>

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

      {MEASURED ? (
        <LegalSection title="Visitor numbers and speed">
          <p>
            <LegalLink href="https://vercel.com/legal/privacy-policy">Vercel</LegalLink>, the company
            that hosts this site, counts visits and measures how fast pages load for us. For this
            your browser sends the address of the page, the site you came from, and loading times.
            Vercel also works out your country, browser and type of device from the request.
          </p>
          <p>
            We cut off the part of the address that can hold search words, and pages that handle
            sign-in codes aren&apos;t reported. Vercel sets no cookies for this, and we only see
            totals. It is separate from your choice about ads.
          </p>
        </LegalSection>
      ) : null}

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
            named on the <LegalLink href="/copyright">Copyright page</LegalLink>. Your browser
            loads them from there, so those sites see your IP address and that you came from here,
            but not which page you are on.
          </li>
          <li>
            <strong>Episodes</strong> that play here are sent to you by the host that stores the
            video, which sees your IP address. Links to streaming services lead to their own sites.
          </li>
          {supabaseConfig && TURNSTILE_SITE_KEY ? (
            <li>
              <strong>A check against bots</strong> runs on the pages for signing in, creating an
              account and asking for a new password. It is Cloudflare&apos;s Turnstile, which gets
              your IP address and details about your browser. See{" "}
              <LegalLink href="https://www.cloudflare.com/turnstile-privacy-policy/">
                its privacy policy
              </LegalLink>
              .
            </li>
          ) : null}
          <li>
            <strong>Advertising</strong> is provided by Adsterra after you allow it or after one
            minute without a choice. The supplied tag loads from <code>bauval.org</code> and may
            send your IP address, browser or device details, and page or referrer information to
            Adsterra and its partners. See{" "}
            <LegalLink href="https://adsterra.com/privacy-policy/">
              Adsterra&apos;s privacy policy
            </LegalLink>
            .
          </li>
        </ul>
      </LegalSection>
    </LegalPage>
  );
}
