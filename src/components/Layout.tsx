import { NavLink } from 'react-router-dom'
import type { ReactNode } from 'react'
import SyncBadge from '../features/sync/SyncBadge'

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="header">
        <div className="container header__inner">
          <NavLink to="/" className="brand">
            <span className="brand__mark" aria-hidden="true">
              FN
            </span>
            Fieldnotes
          </NavLink>
          <nav className="nav" aria-label="Main">
            <NavLink to="/" end>
              Board
            </NavLink>
            <NavLink to="/about">How it works</NavLink>
          </nav>
          <SyncBadge />
        </div>
      </header>
      <main id="main" className="main">
        <div className="container">{children}</div>
      </main>
      <footer className="footer">
        <div className="container">
          <p>
            Tasks are stored in IndexedDB on this device first. The demo sync backend is the public
            restful-api.dev sandbox, so treat it as a sandbox and not as private storage.
          </p>
        </div>
      </footer>
    </div>
  )
}
