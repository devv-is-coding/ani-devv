import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";

import { AppBoot } from "@/components/app-boot";
import { MobileTabs } from "@/components/mobile-tabs";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const sans = Archivo({
  variable: "--face-sans",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: {
    default: "anidevv: watch, track and find anime",
    template: "%s · anidevv",
  },
  description:
    "Find anime, see when the next episode airs, watch from official sources, and pick up where you left off.",
};

export const viewport: Viewport = {
  themeColor: "#0b0a12",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} h-full antialiased`}>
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
        <MobileTabs />
        <AppBoot />
      </body>
    </html>
  );
}
