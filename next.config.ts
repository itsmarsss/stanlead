import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
