import 'server-only'
import type { Sql } from 'postgres'
import { hmacHex } from '@/lib/server/secret'

const hash = (secret: string, token: string) => hmacHex(secret, ['admin_revoked', token])

// token must already be verified; its first part is the expiry time in milliseconds.
export async function revokeSession(sql: Sql, secret: string, token: string): Promise<void> {
  const expiresAt = new Date(Number(token.split('.')[0]))
  await sql`
    insert into admin_session_revoked (token_hash, expires_at) values (${hash(secret, token)}, ${expiresAt})
    on conflict do nothing`
}

export async function isRevoked(sql: Sql, secret: string, token: string): Promise<boolean> {
  return (await sql`select 1 from admin_session_revoked where token_hash = ${hash(secret, token)}`).length > 0
}

// An expired token is refused anyway, so its row is no longer needed.
export async function pruneRevokedSessions(sql: Sql, now: Date): Promise<void> {
  await sql`delete from admin_session_revoked where expires_at < ${now}`
}
