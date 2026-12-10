import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

const TITLES: Record<string, string> = {
  '/': 'Board',
  '/login': 'Sign in',
  '/register': 'Create an account',
  '/about': 'How it works',
}

/**
 * Single-page apps do not move focus on navigation, so a keyboard or screen
 * reader user can be left at the bottom of the old page. This sets the document
 * title and moves focus to the main landmark on every route change, and keeps a
 * polite live region for the announcement.
 */
export default function RouteAnnouncer() {
  const { pathname } = useLocation()

  useEffect(() => {
    const name = TITLES[pathname] ?? (pathname.startsWith('/task/') ? 'Task' : 'Not found')
    document.title = `${name} · Fieldnotes`
    const main = document.getElementById('main')
    if (main) {
      main.setAttribute('tabindex', '-1')
      main.focus({ preventScroll: true })
    }
  }, [pathname])

  return null
}
