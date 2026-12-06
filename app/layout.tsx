import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import "./globals.css";

// Self-hosted at build time by next/font: no request to Google from the browser.
const body = Inter({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display", display: "swap", weight: ["600", "700", "800"] });

const DESCRIPTION = "Say a goal. Bridge finds who can say yes, shows who you know near them, and writes the warm intro.";

export const metadata: Metadata = {
  title: { default: "Bridge · Warm intros to the person who can say yes", template: "%s · Bridge" },
  description: DESCRIPTION,
  applicationName: "Bridge",
  openGraph: { title: "Bridge", description: DESCRIPTION, siteName: "Bridge", type: "website" },
  twitter: { card: "summary_large_image", title: "Bridge", description: DESCRIPTION },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#F8F7F4", colorScheme: "light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable}`}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
