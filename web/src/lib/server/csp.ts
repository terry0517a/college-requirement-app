// The Content-Security-Policy every page gets (next.config.ts); /admin adds script-src to it
// (src/proxy.ts). Imported by next.config.ts, so it must not import server-only.
export const BASE_CSP = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'"
