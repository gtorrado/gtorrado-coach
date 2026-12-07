import type { NextConfig } from "next";

const config: NextConfig = {
  // The knowledge docs are read from disk at runtime as a fallback when the DB copy is missing.
  outputFileTracingIncludes: { "/**": ["./knowledge/**/*.md"] },
  serverExternalPackages: ["web-push"],
  // Keep each visited tab in the phone's memory for a minute, so switching back to it is instant. Saving anything
  // calls router.refresh(), which clears this cache, so an edit always shows straight away.
  experimental: { staleTimes: { dynamic: 60 } },
};

export default config;
