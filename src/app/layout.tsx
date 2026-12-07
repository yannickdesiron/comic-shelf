import type { Metadata } from "next";
import { Barlow_Condensed, Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";

import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Narrow and sturdy, like the lettering on album spines: titles, numbers and the logo.
const display = Barlow_Condensed({ variable: "--font-barlow", subsets: ["latin"], weight: ["600", "700"] });

export const metadata: Metadata = {
  title: "Comic Shelf",
  description: "Een kleine, zelf gehoste stripcollectie.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="nl" className={`${geistSans.variable} ${geistMono.variable} ${display.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans">
        <header className="border-b border-line">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
            <Link href="/" className="flex items-center gap-2 font-display text-2xl font-bold uppercase leading-none tracking-tight">
              <Logo />
              <span>
                Comic <span className="text-accent">Shelf</span>
              </span>
            </Link>
            <nav className="flex items-center gap-4">
              <Link href="/series" className="text-sm text-muted hover:text-ink">
                Reeksen
              </Link>
              {/* Importing is desk work; on a phone the header keeps only what you need in a shop. */}
              <Link href="/import" className="hidden text-sm text-muted hover:text-ink sm:inline">
                Importeren
              </Link>
              <Link
                href="/albums/new"
                aria-label="Album toevoegen"
                className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90"
              >
                <span aria-hidden className="sm:hidden">+ Album</span>
                <span aria-hidden className="hidden sm:inline">Album toevoegen</span>
              </Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-8">{children}</main>
      </body>
    </html>
  );
}

/** Three album spines on a shelf; the same drawing as the favicon (src/app/icon.svg). */
function Logo() {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className="h-7 w-7">
      <rect x="5" y="7" width="6" height="19" rx="1" className="fill-accent" />
      <rect x="13" y="4" width="6" height="22" rx="1" className="fill-ink" />
      <rect x="21" y="9" width="6" height="17" rx="1" transform="rotate(8 24 17.5)" className="fill-muted" />
      <rect x="3" y="26" width="26" height="2.5" rx="1" className="fill-ink" />
    </svg>
  );
}
