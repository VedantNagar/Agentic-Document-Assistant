import type { FormEvent, InputHTMLAttributes, ReactNode } from 'react'

// Shared layout and inputs for the login and register pages, so both look
// the same and a style change happens in one place.

export function AuthCard({
  title,
  subtitle,
  error,
  submitting,
  submitLabel,
  onSubmit,
  footer,
  children,
}: {
  title: string
  subtitle: string
  error: string | null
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
    <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm">
        <h1 className="text-center text-xl font-semibold text-slate-900">Legal Research Assistant</h1>
        <form
          onSubmit={handleSubmit}
          className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
        >
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
            <p className="text-sm text-slate-500">{subtitle}</p>
          </div>

          {error && (
            <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          {children}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-slate-900 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
          >
            {submitting ? 'Please wait…' : submitLabel}
          </button>
        </form>
        <p className="mt-4 text-center text-sm text-slate-600">{footer}</p>
      </div>
    </main>
  )
}

export function Field({ label, ...input }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      <input
        {...input}
        className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
      />
    </label>
  )
}
