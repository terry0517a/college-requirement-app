import 'server-only'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getWriteSql } from '@/db/write-client'
import { getAppSecret } from '@/lib/server/secret'
import { isRevoked } from './revocation'
import { SESSION_COOKIE, verifySessionToken } from './session'

export async function isAdmin(): Promise<boolean> {
  // Read the cookie before anything else so the page is always request-time, even
  // when APP_SECRET is unset at build time (otherwise the redirect gets prerendered).
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  const secret = getAppSecret()
  if (!secret || !token) return false
  if (!verifySessionToken(secret, process.env.ADMIN_PASSWORD, token, new Date())) return false
  // Only a valid token costs a database query. A database error is thrown, not read as
  // "logged out": that would send the owner round in circles through the login page.
  const sql = getWriteSql()
  return sql !== null && !(await isRevoked(sql, secret, token))
}

export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect('/admin/login')
}
