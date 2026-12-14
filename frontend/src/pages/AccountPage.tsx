import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Camera, KeyRound, Trash2, UserRound, type LucideIcon } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api } from '../api/client'
import type { User, Workspace } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { AppLayout } from '../components/AppLayout'
import { Avatar } from '../components/Avatar'
import { focusRing } from '../components/styles'
import { Button, Card, ErrorMessage, Field, SuccessMessage } from '../components/ui'
import { formatDate } from '../lib/format'
import { toAvatarDataUrl } from '../lib/image'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const errorText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback)

type SectionId = 'profile' | 'security' | 'delete'

// `short` labels are for the tab bar on phones, where all three must fit.
const SECTIONS: { id: SectionId; label: string; short: string; icon: LucideIcon; danger?: boolean }[] = [
  { id: 'profile', label: 'Profile', short: 'Profile', icon: UserRound },
  { id: 'security', label: 'Password & security', short: 'Security', icon: KeyRound },
  { id: 'delete', label: 'Delete account', short: 'Delete', icon: Trash2, danger: true },
]

// Account settings, laid out like most apps' settings: a section menu on the
// left (tabs across the top on phones) and the chosen section on the right.
// The section is in the URL (?section=security) so refresh and Back keep it.
export function AccountPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  useDocumentTitle('Account settings')
  const param = searchParams.get('section')
  const section: SectionId = SECTIONS.some((s) => s.id === param) ? (param as SectionId) : 'profile'

  if (!user) return null // RequireAuth only renders this page once the user is loaded

  return (
    <AppLayout>
      <nav aria-label="Breadcrumb" className="text-sm text-subtle">
        <Link to="/" className={`rounded hover:text-fg ${focusRing}`}>
          ← All workspaces
        </Link>
      </nav>
      <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-fg">Account settings</h1>
      <p className="mt-1 text-sm text-muted">Manage your profile, sign-in details and data.</p>

      <div className="mt-8 grid gap-6 md:grid-cols-[14rem_1fr] md:gap-10">
        {/* overflow-x-auto (phone tabs that scroll sideways) would make the
            menu its own scroll box and break "sticky", so it's phone-only. */}
        <nav
          aria-label="Settings sections"
          className="-mx-4 overflow-x-auto border-b border-line px-4 md:sticky md:top-20 md:mx-0 md:self-start md:overflow-visible md:border-0 md:px-0"
        >
          <ul className="flex gap-1 md:flex-col">
            {SECTIONS.map(({ id, label, short, icon: Icon, danger }) => {
              const active = id === section
              const tone = active
                ? danger
                  ? 'border-danger text-danger-text md:bg-danger-soft'
                  : 'border-primary text-fg md:bg-primary-soft md:text-primary-text'
                : `border-transparent md:hover:bg-surface-2 ${danger ? 'text-danger-text' : 'text-muted hover:text-fg'}`
              return (
                <li key={id}>
                  <button
                    onClick={() => setSearchParams(id === 'profile' ? {} : { section: id })}
                    aria-current={active ? 'page' : undefined}
                    className={`flex w-full items-center gap-2.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors md:rounded-lg md:border-b-0 ${tone} ${focusRing}`}
                  >
                    <Icon className="h-4 w-4" aria-hidden />
                    <span className="md:hidden">{short}</span>
                    <span className="hidden md:inline">{label}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="min-w-0 space-y-6">
          {section === 'profile' && (
            <>
              <IdentityCard user={user} />
              <ProfileForm user={user} />
            </>
          )}
          {section === 'security' && <PasswordForm />}
          {section === 'delete' && <DeleteAccount />}
        </div>
      </div>
    </AppLayout>
  )
}

// A settings card: title and description on top, the content, and an optional
// footer bar holding the action button, the layout most settings pages use.
function SettingsCard({
  title,
  description,
  children,
  footer,
  onSubmit,
  danger = false,
}: {
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  onSubmit?: (e: FormEvent) => void
  danger?: boolean
}) {
  const body = (
    <>
      <div className="p-5 sm:p-6">
        <h2 className={`text-base font-semibold ${danger ? 'text-danger-text' : 'text-fg'}`}>{title}</h2>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        <div className="mt-5">{children}</div>
      </div>
      {footer && (
        <div
          className={`flex flex-wrap items-center justify-end gap-3 border-t px-5 py-3 sm:px-6 ${
            danger ? 'border-danger/30 bg-danger-soft/40' : 'border-line bg-surface-2/60'
          }`}
        >
          {footer}
        </div>
      )}
    </>
  )
  return (
    <Card className={`overflow-hidden ${danger ? 'border-danger/40' : ''}`}>
      {onSubmit ? <form onSubmit={onSubmit}>{body}</form> : body}
    </Card>
  )
}

// The top of the profile: photo, name, email and a summary of the account.
function IdentityCard({ user }: { user: User }) {
  const { updateUser } = useAuth()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null)

  useEffect(() => {
    api<Workspace[]>('/workspaces')
      .then(setWorkspaces)
      .catch(() => setWorkspaces(null)) // optional detail; the page works without it
  }, [])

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

  const documents = workspaces?.reduce((n, w) => n + w.document_count, 0)
  const stats: [string, string][] = [
    ['Member since', formatDate(user.created_at)],
    ['Workspaces', workspaces ? String(workspaces.length) : '–'],
    ['Documents', documents !== undefined ? String(documents) : '–'],
  ]

  return (
    <Card className="overflow-hidden">
      {/* A tinted band behind the photo gives the profile a clear header. */}
      <div className="h-20 bg-linear-to-r from-primary-soft to-surface-2" aria-hidden />
      <div className="px-5 pb-5 sm:px-6 sm:pb-6">
        <div className="-mt-12 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex min-w-0 items-end gap-4">
            {/* Clicking the photo is a mouse shortcut; keyboard and screen
                reader users get the "Change photo" button next to it, so
                this one is hidden from them to avoid a duplicate. */}
            <button
              type="button"
              onClick={() => input.current?.click()}
              disabled={busy}
              title="Change photo"
              tabIndex={-1}
              aria-hidden
              className={`group relative shrink-0 rounded-full ring-4 ring-surface ${focusRing}`}
            >
              <Avatar user={user} size="xl" />
              <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100">
                <Camera className="h-6 w-6" aria-hidden />
              </span>
            </button>
            <div className="min-w-0 pb-1">
              <p className="truncate text-lg font-semibold text-fg">{user.name}</p>
              <p className="truncate text-sm text-muted">{user.email}</p>
            </div>
          </div>
          <div className="flex gap-2">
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
        </div>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="Choose a profile photo"
          className="hidden"
          onChange={(e) => upload(e.target.files?.[0])}
        />
        {error && <ErrorMessage className="mt-4">{error}</ErrorMessage>}

        <dl className="mt-6 grid grid-cols-3 divide-x divide-line rounded-lg border border-line">
          {stats.map(([label, value]) => (
            <div key={label} className="px-3 py-3 text-center">
              <dt className="text-xs text-subtle">{label}</dt>
              <dd className="mt-0.5 text-sm font-semibold text-fg">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Card>
  )
}

function ProfileForm({ user }: { user: User }) {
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

  const discard = () => {
    setName(user.name)
    setEmail(user.email)
    setPassword('')
    setMessage(null)
  }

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
    <SettingsCard
      title="Personal information"
      description="Your name is shown in the app. Your email is what you log in with."
      onSubmit={save}
      footer={
        <>
          {changed && (
            <Button type="button" variant="ghost" onClick={discard}>
              Discard
            </Button>
          )}
          <Button type="submit" loading={saving} disabled={!changed || !name.trim()}>
            Save changes
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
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
      </div>
      {message &&
        (message.ok ? <SuccessMessage className="mt-4">{message.text}</SuccessMessage> : <ErrorMessage className="mt-4">{message.text}</ErrorMessage>)}
    </SettingsCard>
  )
}

function PasswordForm() {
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
    <SettingsCard
      title="Change password"
      description="Use at least 8 characters."
      onSubmit={save}
      footer={
        <Button type="submit" loading={saving} disabled={!current || !next || !confirm}>
          Change password
        </Button>
      }
    >
      <div className="grid max-w-md gap-4">
        <Field label="Current password" type="password" required autoComplete="current-password" value={current} onChange={(e) => edit(setCurrent, e.target.value)} />
        <Field
          label="New password"
          type="password"
          required
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          value={next}
          onChange={(e) => edit(setNext, e.target.value)}
        />
        <Field label="Confirm new password" type="password" required autoComplete="new-password" value={confirm} onChange={(e) => edit(setConfirm, e.target.value)} />
      </div>
      {message &&
        (message.ok ? <SuccessMessage className="mt-4">{message.text}</SuccessMessage> : <ErrorMessage className="mt-4">{message.text}</ErrorMessage>)}
    </SettingsCard>
  )
}

function DeleteAccount() {
  const { logout } = useAuth()
  const navigate = useNavigate()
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
    <SettingsCard
      danger
      title="Delete account"
      description="This permanently deletes your account and cannot be undone. Everything below is removed:"
      onSubmit={remove}
      footer={
        <Button type="submit" variant="danger" loading={deleting} disabled={!password}>
          {!deleting && <Trash2 className="h-4 w-4" aria-hidden />}
          Delete everything permanently
        </Button>
      }
    >
      <ul className="mb-5 list-disc space-y-1 pl-5 text-sm text-muted">
        <li>All workspaces, with their documents and chats</li>
        <li>The uploaded PDF files and their search index</li>
        <li>Your profile and login</li>
      </ul>
      <div className="max-w-md">
        <Field
          label="Enter your password to confirm"
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value)
            setError(null)
          }}
        />
      </div>
      {error && <ErrorMessage className="mt-4">{error}</ErrorMessage>}
    </SettingsCard>
  )
}
