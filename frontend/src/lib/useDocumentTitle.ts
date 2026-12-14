import { useEffect } from 'react'

const APP_NAME = 'Legal Research Assistant'

// Sets the browser tab's title, e.g. "Sharma v. State · Legal Research
// Assistant", so several open tabs (and browser history) can be told apart.
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME
  }, [title])
}
