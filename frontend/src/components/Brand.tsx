import { Scale } from 'lucide-react'

// Logo mark + name. The scales of justice say "legal" at a glance; the serif
// name gives it the feel of a law document rather than a generic app.
// compact: on narrow screens show only the mark, so the header fits one line.
export function Brand({ size = 'md', compact = false }: { size?: 'md' | 'lg'; compact?: boolean }) {
  const large = size === 'lg'
  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        className={`flex items-center justify-center rounded-lg bg-primary text-on-primary shadow-sm ${large ? 'h-10 w-10' : 'h-8 w-8'}`}
        aria-hidden
      >
        <Scale className={large ? 'h-5 w-5' : 'h-4 w-4'} />
      </span>
      <span className={`font-serif font-semibold tracking-tight text-fg ${large ? 'text-xl' : 'text-base'} ${compact ? 'hidden sm:inline' : ''}`}>
        Legal Research Assistant
      </span>
    </span>
  )
}
