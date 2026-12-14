import type { User } from '../api/types'
import { initials } from '../lib/format'

const sizes = {
  sm: 'h-8 w-8 text-xs',
  lg: 'h-20 w-20 text-2xl',
}

// The user's photo, or their initials on a tinted circle when there is none.
export function Avatar({ user, size = 'sm' }: { user: Pick<User, 'name' | 'profile_image'> | null; size?: keyof typeof sizes }) {
  if (user?.profile_image) {
    return <img src={user.profile_image} alt="" className={`${sizes[size]} shrink-0 rounded-full object-cover`} />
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
