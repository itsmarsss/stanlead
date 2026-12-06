import type { NextConfig } from "next";

// Basic security headers for the public host. Nothing here touches the body or caching, so the
// SSE routes and the card's share-preview image are unaffected. The card page carries the bridge
// token in ?k=, so it sends no referrer at all (its links go to booking pages and proof sites).
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/c/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
  // Native or heavy server-only modules: load them from node_modules at runtime, never bundle.
  serverExternalPackages: ["better-sqlite3", "jsdom", "@mozilla/readability"],
  // The fixtures are read from disk at request time by the mock routes.
  outputFileTracingIncludes: {
    "/api/mock-run": ["./eval/fixtures/*"], "/api/mock-card": ["./eval/fixtures/*"],
    // The "demo" Path Card (ALLOW_MOCK=1) reads the fixture card too.
    "/api/cards/[id]": ["./eval/fixtures/*"], "/api/cards/[id]/vouch": ["./eval/fixtures/*"],
    "/api/cards/[id]/accept": ["./eval/fixtures/*"], "/c/[id]": ["./eval/fixtures/*"],
  },
};

export default nextConfig;
