import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

// Thrown here as well as in the page: only then does Next take the title from not-found.tsx.
export function generateMetadata(): Metadata {
  notFound()
}

// Catches every unmatched URL under a locale so it renders [locale]/not-found.tsx with a real 404.
export default function CatchAll() {
  notFound()
}
