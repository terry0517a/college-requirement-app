type Env = { SITE_URL?: string; VERCEL_PROJECT_PRODUCTION_URL?: string }

/** SITE_URL if set, else the project's production domain (Vercel sets it), else localhost. No trailing slash. */
export function resolveSiteUrl(env: Env): string {
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL
  return (env.SITE_URL || (vercel ? `https://${vercel}` : 'http://localhost:3000')).replace(/\/+$/, '')
}

/** Public origin of the site; shared by canonical URLs, link previews, the sitemap and robots. */
export const SITE_URL = resolveSiteUrl({
  SITE_URL: process.env.SITE_URL,
  VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
})
