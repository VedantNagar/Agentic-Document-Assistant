import { useCallback, useEffect, useState } from 'react'

export type ThemeChoice = 'system' | 'light' | 'dark'

const KEY = 'theme' // same key as the early script in index.html
const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

function apply(choice: ThemeChoice) {
  const dark = choice === 'dark' || (choice === 'system' && darkQuery().matches)
  document.documentElement.classList.toggle('dark', dark)
}

// The user's theme choice, saved in the browser. "system" follows the
// computer's light/dark setting, including when it changes (e.g. at sunset).
export function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>(() => (localStorage.getItem(KEY) as ThemeChoice) || 'system')

  useEffect(() => {
    apply(choice)
    if (choice !== 'system') return
    const query = darkQuery()
    const onChange = () => apply('system')
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [choice])

  const change = useCallback((next: ThemeChoice) => {
    localStorage.setItem(KEY, next)
    setChoice(next)
  }, [])

  return { choice, change }
}
