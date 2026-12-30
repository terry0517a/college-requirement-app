import type { NextConfig } from "next";
import { BASE_CSP } from "./src/lib/server/csp";

// Applied to every response. No script-src here: Next.js inlines scripts, so a strict policy
// needs a nonce per request, which prerendered public pages cannot have. src/proxy.ts adds
// one for /admin. These directives are safe without it.
const securityHeaders = [
  {
    key: 'Content-Security-Policy',
    value: BASE_CSP,
  },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
]

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // A case's private manage link carries its token in the path: never send it on as a referrer.
      // Listed last so it overrides the site-wide Referrer-Policy.
      { source: '/:locale/cases/manage/:token', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] },
    ]
  },
  cacheComponents: true,
  // false: with partial prefetching on, notFound() pages are sent with status 200 (soft 404).
  partialPrefetching: false,
  experimental: {
    // The database is remote (Supabase, Seoul). Building every page at once opened
    // dozens of connections; some were reset and pages hit the "use cache" timeout.
    // Fewer pages in flight per worker, and a retry for the odd dropped connection.
    staticGenerationMaxConcurrency: 2,
    staticGenerationRetryCount: 3,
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
