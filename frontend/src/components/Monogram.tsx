import { initials } from '../lib/format'

// Each pairs a soft background with a text colour readable on it, in light
// and dark mode.
const TINTS = [
  'bg-blue-500/12 text-blue-700 dark:text-blue-300',
  'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  'bg-rose-500/12 text-rose-700 dark:text-rose-300',
  'bg-violet-500/12 text-violet-700 dark:text-violet-300',
  'bg-cyan-500/12 text-cyan-800 dark:text-cyan-300',
]

// The same name always gets the same colour, so a case is recognisable at a
// glance across visits, like a contact's avatar.
function tintFor(name: string): string {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) | 0
  return TINTS[Math.abs(hash) % TINTS.length]
}

const sizes = { sm: 'h-6 w-6 rounded-md text-[10px]', md: 'h-10 w-10 rounded-lg text-sm' }

// A workspace's coloured initials, the same on its card and in the sidebar.
export function Monogram({ name, size = 'md' }: { name: string; size?: keyof typeof sizes }) {
  return (
    <span aria-hidden className={`flex shrink-0 items-center justify-center font-semibold ${sizes[size]} ${tintFor(name)}`}>
      {initials(name)}
    </span>
  )
}
