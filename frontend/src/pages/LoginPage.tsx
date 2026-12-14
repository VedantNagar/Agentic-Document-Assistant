import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { SESSION_EXPIRED_KEY } from '../api/client'
import { useAuth } from '../auth/useAuth'
import { AuthCard, Field } from '../components/AuthForm'
import { useDocumentTitle } from '../lib/useDocumentTitle'

export function LoginPage() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  // RequireAuth stored the page the user wanted before being sent here.
  const from = (location.state as { from?: string } | null)?.from ?? '/'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  // Set by the API client when a request was rejected because the login had
  // expired. Read once, so the note doesn't come back on the next visit.
  const [expired] = useState(() => sessionStorage.getItem(SESSION_EXPIRED_KEY) === '1')
  useEffect(() => sessionStorage.removeItem(SESSION_EXPIRED_KEY), [])
  useDocumentTitle('Log in')

  if (user) return <Navigate to={from} replace />

  const submit = async () => {
    setError(null)
    setSubmitting(true)
    try {
      await login(email, password)
      navigate(from, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthCard
      title="Log in"
      subtitle="Welcome back."
      error={error}
      notice={expired ? 'Your session has ended. Please log in again to continue where you left off.' : null}
      submitting={submitting}
      submitLabel="Log in"
      onSubmit={submit}
      footer={
        <>
          No account yet?{' '}
          <Link to="/register" className="font-medium text-primary-text underline-offset-2 hover:underline">
            Create one
          </Link>
        </>
      }
    >
      <Field label="Email" type="email" autoComplete="email" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
      <Field
        label="Password"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
    </AuthCard>
  )
}
