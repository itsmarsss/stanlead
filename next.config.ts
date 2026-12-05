import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The fixtures are read from disk at request time by the mock routes.
  outputFileTracingIncludes: { "/api/mock-run": ["./eval/fixtures/*"], "/api/mock-card": ["./eval/fixtures/*"] },
};

export default nextConfig;
