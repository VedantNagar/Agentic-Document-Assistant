import type { FormEvent, ReactNode } from 'react'
import { Brand } from './Brand'
import { ThemeToggle } from './ThemeToggle'
import { Button, ErrorMessage } from './ui'

export { Field } from './ui'

// Shared frame for the login and register pages, so both look the same and
// a style change happens in one place.
export function AuthCard({
  title,
  subtitle,
  error,
  notice,
  submitting,
  submitLabel,
  onSubmit,
  footer,
  children,
}: {
  title: string
  subtitle: string
  error: string | null
  // A neutral note above the form, e.g. why the user was logged out.
  notice?: string | null
  submitting: boolean
  submitLabel: string
  onSubmit: () => void
  footer: ReactNode
  children: ReactNode
}) {
  const handleSubmit = (e: FormEvent) => {
    // Stop the browser's default full-page reload; we send the request ourselves.
    e.preventDefault()
    onSubmit()
  }

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center px-4 py-12">
      {/* Soft wash of the brand colour behind the card; purely decorative. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-primary-soft to-transparent"
      />
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <div className="relative w-full max-w-sm">
        <div className="flex justify-center">
          <Brand size="lg" />
        </div>
        <p className="mt-3 text-center text-sm text-muted">Ask questions about your case documents and get answers with page references.</p>

        <form onSubmit={handleSubmit} className="mt-8 space-y-4 rounded-2xl border border-line bg-surface p-6 shadow-sm">
          <div>
            <h1 className="text-lg font-semibold text-fg">{title}</h1>
            <p className="text-sm text-muted">{subtitle}</p>
          </div>

          {notice && !error && (
            <p role="status" className="rounded-lg bg-primary-soft px-3 py-2 text-sm text-primary-text">
              {notice}
            </p>
          )}
          {error && <ErrorMessage>{error}</ErrorMessage>}

          {children}

          <Button type="submit" loading={submitting} className="w-full">
            {submitting ? 'Please wait…' : submitLabel}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-muted">{footer}</p>
      </div>
    </main>
  )
}
