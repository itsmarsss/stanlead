import type { Metadata, Viewport } from "next";
import { Baloo_2, Inter, Nunito, Playfair_Display } from "next/font/google";
import "./globals.css";
import { THEME_BOOT } from "@/lib/client/theme";

// Self-hosted at build time by next/font: no request to Google from the browser.
const body = Inter({ subsets: ["latin"], variable: "--font-body", display: "swap" });
// The rounded face for the guide's speech bubbles, name plates and quick replies (D34).
const round = Nunito({ subsets: ["latin"], weight: ["700", "800", "900"], variable: "--font-round", display: "swap" });
// The display face for the shout word, the name tag and the choices.
const serif = Playfair_Display({ subsets: ["latin"], style: ["normal", "italic"], weight: ["400", "500"], variable: "--font-serif", display: "swap" });
const shout = Baloo_2({ subsets: ["latin"], weight: ["700", "800"], variable: "--font-shout", display: "swap" });

const DESCRIPTION = "Say a goal. StanLead finds who can say yes, shows who you know near them, and writes the warm intro.";

export const metadata: Metadata = {
  title: { default: "StanLead · Warm intros to the person who can say yes", template: "%s · StanLead" },
  description: DESCRIPTION,
  applicationName: "StanLead",
  openGraph: { title: "StanLead", description: DESCRIPTION, siteName: "StanLead", type: "website" },
  twitter: { card: "summary_large_image", title: "StanLead", description: DESCRIPTION },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, // The palette's --bg in each theme (dev/brand/palette.md).
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F6F6FB" }, { media: "(prefers-color-scheme: dark)", color: "#0E0D1A" }],
  colorScheme: "light dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${body.variable} ${round.variable} ${shout.variable} ${serif.variable}`}>
      {/* ?theme=, the saved choice or the system theme, applied before paint (lib/client/theme.ts). */}
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /></head>
      <body className="min-h-screen antialiased"><div aria-hidden className="page-ht" />{children}</body>
    </html>
  );
}
