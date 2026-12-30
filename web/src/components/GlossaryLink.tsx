export type GlossaryTerm = 'level' | 'standards' | 'check' | 'multiplier' | 'tiebreak' | 'weighted' | 'names'

/** A label that jumps to its entry in the glossary at the bottom of the programme page. */
export default function GlossaryLink({ term, children }: { term: GlossaryTerm; children: React.ReactNode }) {
  return (
    <a href={`#term-${term}`} className="underline decoration-dotted underline-offset-4 hover:text-brand">
      {children}
    </a>
  )
}
