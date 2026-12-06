import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

// Self-hosted at build time by next/font: no request to Google from the browser.
const body = Inter({ subsets: ["latin"], variable: "--font-body", display: "swap" });

const DESCRIPTION = "Say a goal. StanLead finds who can say yes, shows who you know near them, and writes the warm intro.";

export const metadata: Metadata = {
  title: { default: "StanLead · Warm intros to the person who can say yes", template: "%s · StanLead" },
  description: DESCRIPTION,
  applicationName: "StanLead",
  openGraph: { title: "StanLead", description: DESCRIPTION, siteName: "StanLead", type: "website" },
  twitter: { card: "summary_large_image", title: "StanLead", description: DESCRIPTION },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#FFFFFF", colorScheme: "light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={body.variable}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
