// Shared class strings. Kept out of ui.tsx because Vite's fast refresh only
// works for files that export nothing but components.

// The visible focus ring matters for keyboard users; one definition for all.
export const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-canvas'

// Touch screens get 16px text: iPhones zoom the whole page into any smaller field.
export const inputClass =
  'block w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg pointer-coarse:text-base placeholder:text-subtle transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:opacity-60'
