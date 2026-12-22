import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";

import { AppBoot } from "@/components/app-boot";
import { AdvertisingConsentBanner } from "@/components/ads/consent-ui";
import { MobileTabs } from "@/components/mobile-tabs";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { VisitMeasurements } from "@/components/visit-measurements";
import { MEASURED } from "@/lib/monitoring/measure";
import { siteUrl } from "@/lib/site";
import "./globals.css";

/*
 * Archivo, with its width axis. The files are in the project so that a build
 * doesn't depend on Google Fonts. The browser fetches the two smaller sets only
 * for text that needs them, such as the "ō" in a romaji title. Next.js reads these
 * settings from the source, so they can't share constants.
 */
const sans = localFont({
  src: "./fonts/archivo-latin.woff2",
  variable: "--face-sans",
  weight: "100 900",
  style: "normal",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
});
const sansExt = localFont({
  src: "./fonts/archivo-latin-ext.woff2",
  variable: "--face-sans-ext",
  weight: "100 900",
  style: "normal",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-stretch", value: "62% 125%" },
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
    },
  ],
});
const sansVietnamese = localFont({
  src: "./fonts/archivo-vietnamese.woff2",
  variable: "--face-sans-vi",
  weight: "100 900",
  style: "normal",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-stretch", value: "62% 125%" },
    {
      prop: "unicode-range",
      value:
        "U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB",
    },
  ],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: "anidevv: watch, track and find anime",
    template: "%s · anidevv",
  },
  description:
    "Discover anime, explore genres, check episode schedules, and track your watchlist on an anime site supported by ads. No donations or payments requested.",
};

export const viewport: Viewport = {
  themeColor: "#0b0a12",
  // Without this the browser reports no safe areas, and the tabs sit under the home bar.
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${sansExt.variable} ${sansVietnamese.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-100 focus:rounded-card focus:bg-ink-800 focus:px-4 focus:py-2"
        >
          Skip to content
        </a>
        <SiteHeader />
        {/* A full screen at least, so the footer never jumps while a page loads. */}
        <main id="main" className="min-h-svh w-full grow">
          {children}
        </main>
        <SiteFooter />
        <Suspense fallback={null}>
          <AdvertisingConsentBanner />
        </Suspense>
        <MobileTabs />
        <AppBoot />
        {MEASURED ? <VisitMeasurements /> : null}
      </body>
    </html>
  );
}
