import type { Metadata, Viewport } from "next";
import { Archivo, Inter, Instrument_Serif } from "next/font/google";
import "./globals.css";

// Self-hosted at build time by next/font: no request to Google from the browser.
const body = Inter({ subsets: ["latin"], variable: "--font-body", display: "swap" });
// Headlines and questions: Archivo, condensed through its width axis (D34).
const display = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-display-face", display: "swap" });
// The stressed words in a question and the step numbers: a serif italic.
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-serif-face", display: "swap" });

const DESCRIPTION = "Say a goal. Bridge finds who can say yes, shows who you know near them, and writes the warm intro.";

export const metadata: Metadata = {
  title: { default: "Bridge · Warm intros to the person who can say yes", template: "%s · Bridge" },
  description: DESCRIPTION,
  applicationName: "Bridge",
  openGraph: { title: "Bridge", description: DESCRIPTION, siteName: "Bridge", type: "website" },
  twitter: { card: "summary_large_image", title: "Bridge", description: DESCRIPTION },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#F3EFE8", colorScheme: "light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable} ${serif.variable}`}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
