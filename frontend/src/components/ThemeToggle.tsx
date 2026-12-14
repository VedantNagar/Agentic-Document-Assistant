import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme, type ThemeChoice } from '../theme/useTheme'
import { focusRing } from './styles'

const options: { value: ThemeChoice; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
]

// Three small buttons rather than one that cycles: you see all choices and
// which one is active, with no guessing what the next click will do.
export function ThemeToggle() {
  const { choice, change } = useTheme()

  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex rounded-lg border border-line bg-surface p-0.5">
      {options.map(({ value, label, Icon }) => (
        <button
          key={value}
          role="radio"
          aria-checked={choice === value}
          aria-label={`${label} theme`}
          title={`${label} theme`}
          onClick={() => change(value)}
          className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${focusRing} ${
            choice === value ? 'bg-surface-2 text-fg' : 'text-subtle hover:text-fg'
          }`}
        >
          <Icon className="h-4 w-4" aria-hidden />
        </button>
      ))}
    </div>
  )
}
