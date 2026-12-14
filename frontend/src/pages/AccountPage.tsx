import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Camera, Trash2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { api } from '../api/client'
import type { User, Workspace } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { AppLayout } from '../components/AppLayout'
import { Avatar } from '../components/Avatar'
import { focusRing } from '../components/styles'
import { Button, Card, ErrorMessage, Field, SuccessMessage } from '../components/ui'
import { formatDate } from '../lib/format'
import { toAvatarDataUrl } from '../lib/image'

const errorText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback)

// Account settings: photo, name and email, password, and deleting the account.
// Each section saves on its own, so a mistake in one doesn't lose the others.
export function AccountPage() {
  const { user } = useAuth()
  if (!user) return null // RequireAuth only renders this page once the user is loaded

  return (
    <AppLayout>
      <div className="mx-auto max-w-2xl">
        <nav aria-label="Breadcrumb" className="text-sm text-subtle">
          <Link to="/" className={`rounded hover:text-fg ${focusRing}`}>
            ← All workspaces
          </Link>
        </nav>
        <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-fg">Account</h1>
        <p className="mt-1 text-sm text-muted">Your profile, sign-in details and data.</p>

        <div className="mt-8 space-y-6">
          <ProfileSection user={user} />
          <PasswordSection />
          <DeleteSection />
        </div>
      </div>
    </AppLayout>
  )
}

function Section({ title, description, children, danger = false }: { title: string; description?: string; children: ReactNode; danger?: boolean }) {
  return (
    <Card className={`p-5 sm:p-6 ${danger ? 'border-danger/40' : ''}`}>
      <h2 className={`text-base font-semibold ${danger ? 'text-danger-text' : 'text-fg'}`}>{title}</h2>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      <div className="mt-5">{children}</div>
    </Card>
  )
}

function ProfileSection({ user }: { user: User }) {
  const { updateUser } = useAuth()
  const [name, setName] = useState(user.name)
  const [email, setEmail] = useState(user.email)
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  // A "Saved" or error message is about the last attempt; hide it once the
  // user edits again, so it can't be mistaken for the state of the new input.
  const edit = (set: (v: string) => void, value: string) => {
    set(value)
    setMessage(null)
  }

  const emailChanged = email.trim().toLowerCase() !== user.email.toLowerCase()
  const changed = name.trim() !== user.name || emailChanged

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setMessage(null)
    try {
      const updated = await api<User>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          ...(emailChanged ? { email: email.trim(), current_password: password } : {}),
        }),
      })
      updateUser(updated)
      setName(updated.name)
      setEmail(updated.email)
      setPassword('')
      setMessage({ ok: true, text: emailChanged ? 'Saved. Use your new email the next time you log in.' : 'Saved.' })
    } catch (err) {
      setMessage({ ok: false, text: errorText(err, 'Could not save your profile.') })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Section title="Profile">
      <PhotoPicker user={user} />
      <Stats user={user} />

      <form onSubmit={save} className="mt-6 space-y-4 border-t border-line pt-6">
        <Field label="Name" required maxLength={100} autoComplete="name" value={name} onChange={(e) => edit(setName, e.target.value)} />
        <Field label="Email" type="email" required autoComplete="email" value={email} onChange={(e) => edit(setEmail, e.target.value)} />
        {/* The email is the login, so changing it asks for the password. */}
        {emailChanged && (
          <Field
            label="Current password"
            hint="Needed to change the email you log in with."
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => edit(setPassword, e.target.value)}
          />
        )}
        {message && (message.ok ? <SuccessMessage>{message.text}</SuccessMessage> : <ErrorMessage>{message.text}</ErrorMessage>)}
        <div className="flex justify-end">
          <Button type="submit" loading={saving} disabled={!changed || !name.trim()}>
            Save changes
          </Button>
        </div>
      </form>
    </Section>
  )
}

function PhotoPicker({ user }: { user: User }) {
  const { updateUser } = useAuth()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const upload = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const image = await toAvatarDataUrl(file)
      updateUser(await api<User>('/auth/me/avatar', { method: 'PUT', body: JSON.stringify({ image }) }))
    } catch (err) {
      setError(errorText(err, 'Could not update your photo.'))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = '' // allow picking the same file again
    }
  }

  const remove = async () => {
    setBusy(true)
    setError(null)
    try {
      updateUser(await api<User>('/auth/me/avatar', { method: 'DELETE' }))
    } catch (err) {
      setError(errorText(err, 'Could not remove your photo.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="flex items-center gap-5">
        <Avatar user={user} size="lg" />
        <div>
          <p className="font-medium text-fg">{user.name}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" loading={busy} onClick={() => input.current?.click()}>
              {!busy && <Camera className="h-4 w-4" aria-hidden />}
              {user.profile_image ? 'Change photo' : 'Add photo'}
            </Button>
            {user.profile_image && (
              <Button variant="ghost" size="sm" disabled={busy} onClick={remove}>
                Remove photo
              </Button>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Choose a profile photo"
            className="hidden"
            onChange={(e) => upload(e.target.files?.[0])}
          />
        </div>
      </div>
      {error && <ErrorMessage className="mt-3">{error}</ErrorMessage>}
    </div>
  )
}

// A one-line summary of what the account holds; also makes clear what
// "Delete account" below would remove.
function Stats({ user }: { user: User }) {
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null)

  useEffect(() => {
    api<Workspace[]>('/workspaces')
      .then(setWorkspaces)
      .catch(() => setWorkspaces(null)) // optional detail; the page works without it
  }, [])

  const documents = workspaces?.reduce((n, w) => n + w.document_count, 0) ?? 0

  return (
    <dl className="mt-5 grid grid-cols-3 gap-3 text-center">
      {[
        ['Member since', formatDate(user.created_at)],
        ['Workspaces', workspaces ? String(workspaces.length) : '–'],
        ['Documents', workspaces ? String(documents) : '–'],
      ].map(([label, value]) => (
        <div key={label} className="rounded-lg bg-surface-2 px-2 py-3">
          <dt className="text-xs text-subtle">{label}</dt>
          <dd className="mt-0.5 text-sm font-semibold text-fg">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function PasswordSection() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const edit = (set: (v: string) => void, value: string) => {
    set(value)
    setMessage(null)
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setMessage(null)
    if (next !== confirm) {
      setMessage({ ok: false, text: 'The new passwords do not match.' })
      return
    }
    setSaving(true)
    try {
      await api<void>('/auth/me/password', {
        method: 'PUT',
        body: JSON.stringify({ current_password: current, new_password: next }),
      })
      setCurrent('')
      setNext('')
      setConfirm('')
      setMessage({ ok: true, text: 'Password changed.' })
    } catch (err) {
      setMessage({ ok: false, text: errorText(err, 'Could not change your password.') })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Section title="Password" description="Use at least 8 characters. A short sentence is easier to remember than random symbols.">
      <form onSubmit={save} className="space-y-4">
        <Field label="Current password" type="password" required autoComplete="current-password" value={current} onChange={(e) => edit(setCurrent, e.target.value)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="New password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={next} onChange={(e) => edit(setNext, e.target.value)} />
          <Field label="Confirm new password" type="password" required autoComplete="new-password" value={confirm} onChange={(e) => edit(setConfirm, e.target.value)} />
        </div>
        {message && (message.ok ? <SuccessMessage>{message.text}</SuccessMessage> : <ErrorMessage>{message.text}</ErrorMessage>)}
        <div className="flex justify-end">
          <Button type="submit" loading={saving}>
            Change password
          </Button>
        </div>
      </form>
    </Section>
  )
}

function DeleteSection() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const remove = async (e: FormEvent) => {
    e.preventDefault()
    setDeleting(true)
    setError(null)
    try {
      await api<void>('/auth/me', { method: 'DELETE', body: JSON.stringify({ password }) })
      logout()
      navigate('/login', { replace: true })
    } catch (err) {
      setError(errorText(err, 'Could not delete your account.'))
      setDeleting(false)
    }
  }

  return (
    <Section
      danger
      title="Delete account"
      description="Permanently deletes your account with all workspaces, uploaded documents and chats. This cannot be undone."
    >
      {!open ? (
        <Button variant="secondary" onClick={() => setOpen(true)} className="text-danger-text">
          <Trash2 className="h-4 w-4" aria-hidden />
          Delete my account…
        </Button>
      ) : (
        <form onSubmit={remove} className="space-y-4">
          <Field
            label="Enter your password to confirm"
            type="password"
            required
            autoFocus
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setOpen(false)
                setPassword('')
                setError(null)
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={deleting} disabled={!password}>
              Delete everything permanently
            </Button>
          </div>
        </form>
      )}
    </Section>
  )
}
