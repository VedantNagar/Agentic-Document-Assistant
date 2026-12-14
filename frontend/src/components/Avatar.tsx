import { useState } from 'react'
import type { User } from '../api/types'
import { initials } from '../lib/format'

const sizes = {
  sm: 'h-8 w-8 text-xs',
  lg: 'h-20 w-20 text-2xl',
  xl: 'h-24 w-24 text-3xl',
}

// The user's photo, or their initials on a tinted circle when there is none.
export function Avatar({ user, size = 'sm' }: { user: Pick<User, 'name' | 'profile_image'> | null; size?: keyof typeof sizes }) {
  // Remember which image failed to load (e.g. an account made through the
  // API docs, whose "photo" is the placeholder text "string"), and show
  // initials instead of an empty broken-image circle. Keyed by the URL, so
  // a newly uploaded photo is tried again.
  const [failed, setFailed] = useState<string | null>(null)
  const src = user?.profile_image

  if (src && src !== failed) {
    return <img src={src} alt="" onError={() => setFailed(src)} className={`${sizes[size]} shrink-0 rounded-full object-cover`} />
  }
  return (
    <span
      aria-hidden
      className={`${sizes[size]} flex shrink-0 items-center justify-center rounded-full bg-primary-soft font-semibold text-primary-text`}
    >
      {user ? initials(user.name) : ''}
    </span>
  )
}
