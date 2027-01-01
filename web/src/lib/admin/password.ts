import 'server-only'
import { createHash, timingSafeEqual } from 'node:crypto'

const digest = (s: string) => createHash('sha256').update(s).digest()

// There is no default password: unset or empty never matches.
export function checkPassword(input: string): boolean {
  const expected = process.env.ADMIN_PASSWORD
  if (!expected) return false
  return timingSafeEqual(digest(input), digest(expected)) && input.length > 0
}

// Told to the owner on the admin start page, which only a logged-in visitor sees.
export function isPasswordShort(): boolean {
  const p = process.env.ADMIN_PASSWORD
  return !!p && p.length < 16
}
