import { Component, type ErrorInfo, type ReactNode } from 'react'

// Without this, any unexpected error while drawing a page unmounts the whole
// app and leaves a blank white screen, with no hint of what to do. This
// shows a short message and a way out instead.
//
// A class component because React only offers error boundaries as classes.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Kept in the browser console for debugging; users see the message below.
    console.error('Page crashed:', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <h1 className="font-serif text-2xl font-semibold text-fg">Something went wrong</h1>
          <p className="mt-2 text-sm text-muted">
            This page hit an unexpected error. Your documents and chats are safe. Reloading usually fixes it.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              onClick={() => window.location.reload()}
              className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover"
            >
              Reload page
            </button>
            <a href="/" className="flex h-10 items-center rounded-lg border border-line px-4 text-sm font-medium text-fg hover:bg-surface-2">
              Go to workspaces
            </a>
          </div>
        </div>
      </div>
    )
  }
}
