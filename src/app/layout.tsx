import type { Metadata } from "next";
import { Space_Grotesk, JetBrains_Mono } from "next/font/google";
import { META } from "./data";
import { SearchPalette } from "./search";
import { Account } from "./account";
import "./globals.css";
import "./theme.css";

const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-display" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-code" });

/**
 * Derived from the payload rather than hardcoded, so a refresh that changes the
 * window updates the tab and any shared link along with the page.
 */
export function generateMetadata(): Metadata {
  const title = `Matine · ${META.city}`;
  const window = `${META.range.start} to ${META.range.end}`;
  return {
    metadataBase: new URL("https://matine.kafagoz.com"),
    title,
    description: `What's on in ${META.city}: theatre, stand-up, music and cinema, ${window}.`,
    openGraph: { title, description: `What's on in ${META.city}, ${window}.` },
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${mono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-neutral-950 font-sans">
        <Account />
        {children}
        <SearchPalette />
      </body>
    </html>
  );
}
