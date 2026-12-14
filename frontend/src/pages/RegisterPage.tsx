import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { api, ApiError } from '../api/client'
import { useAuth } from '../auth/useAuth'
import { AuthCard, Field } from '../components/AuthForm'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const MIN_PASSWORD = 8 // Same rule as the backend's UserCreate schema.

export function RegisterPage() {
  useDocumentTitle('Create account')
  const { user, register } = useAuth()
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [inviteRequired, setInviteRequired] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // On a public server only invited people may register; ask whether this
  // server wants a code so the field isn't shown when it's not needed.
  useEffect(() => {
    api<{ invite_code_required: boolean }>('/auth/config')
      .then((c) => setInviteRequired(c.invite_code_required))
      .catch(() => setInviteRequired(false)) // the backend still enforces it
  }, [])

  if (user) return <Navigate to="/" replace />

  const submit = async () => {
    // Checked here for an instant message; the backend checks again regardless.
    if (password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters.`)
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }

    setError(null)
    setSubmitting(true)
    try {
      await register(name.trim(), email, password, inviteCode.trim() || undefined)
      navigate('/', { replace: true })
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError('An account with this email already exists. Try logging in.')
      } else {
        setError(err instanceof Error ? err.message : 'Registration failed.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthCard
      title="Create account"
      subtitle="Upload documents and ask questions about them."
      error={error}
      submitting={submitting}
      submitLabel="Create account"
      onSubmit={submit}
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-primary-text underline-offset-2 hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <Field label="Name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} />
      <Field label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <Field
        label="Password"
        type="password"
        autoComplete="new-password"
        required
        minLength={MIN_PASSWORD}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <Field
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        required
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
      />
      {inviteRequired && (
        <Field
          label="Invite code"
          autoComplete="off"
          required
          placeholder="Ask the person who invited you"
          value={inviteCode}
          onChange={(e) => setInviteCode(e.target.value)}
        />
      )}
    </AuthCard>
  )
}
