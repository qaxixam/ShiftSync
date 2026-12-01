import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

/**
 * Headers every response carries. They switch off a few browser behaviours attackers rely on:
 * guessing file types, putting the site in someone else's frame, and leaking full URLs to other sites.
 * A full script-src Content-Security-Policy is not set here: it needs a per-request nonce, which is a bigger
 * change than a config line. The directives below are the ones that are safe without one.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Location is needed for clock-in, on this site only. Camera and microphone are never used.
  { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=(), payment=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false, // do not announce the framework to every visitor
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
