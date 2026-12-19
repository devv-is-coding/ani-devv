import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_JP, Space_Grotesk } from "next/font/google";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const display = Space_Grotesk({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "700"],
});

const sans = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

// Native titles are shown throughout; without this they fall back to whatever
// CJK face the OS happens to have.
const jp = Noto_Sans_JP({
  variable: "--font-jp",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: {
    default: "anidevv — find anime, and where to watch it",
    template: "%s · anidevv",
  },
  description:
    "Browse trending and seasonal anime, track what you're watching, and see which services legally stream each title.",
};

export const viewport: Viewport = {
  themeColor: "#0a0a12",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${sans.variable} ${jp.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-100 focus:rounded-md focus:bg-ink-800 focus:px-4 focus:py-2"
        >
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" className="mx-auto w-full max-w-7xl grow px-4 py-8">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
