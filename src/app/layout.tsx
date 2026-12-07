import type { Metadata } from "next";
import { Space_Grotesk, JetBrains_Mono, Limelight } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { META } from "./data";
import { SearchPalette } from "./search";
import { Account } from "./account";
import { LANG_BOOT, LangSync, SERVER_LANG } from "./i18n";
import "./globals.css";
import "./theme.css";

const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-display" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-code" });
/** Art-deco marquee face, only for the Matine wordmark. */
const marquee = Limelight({ subsets: ["latin"], weight: "400", variable: "--font-marquee" });

/**
 * Derived from the payload rather than hardcoded, so a refresh that changes the
 * window updates the tab and any shared link along with the page.
 */
export function generateMetadata(): Metadata {
  const title = "Matine";
  const description = `Plays, stand-up, concerts and indie cinema on ${META.city}'s stages and screens, for the next two months.`;
  return {
    metadataBase: new URL("https://matine.kafagoz.com"),
    title,
    description,
    openGraph: { title, description },
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang={SERVER_LANG}
      // LANG_BOOT may change lang and add a class before hydration.
      suppressHydrationWarning
      className={`${display.variable} ${mono.variable} ${marquee.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: LANG_BOOT }} />
      </head>
      <body className="flex min-h-full flex-col bg-neutral-950 font-sans">
        <LangSync />
        <Account />
        {children}
        <SearchPalette />
        <Analytics />
      </body>
    </html>
  );
}
