import { NavLink } from 'react-router-dom'
import type { ReactNode } from 'react'
import SyncBadge from '../features/sync/SyncBadge'
import UserMenu from './UserMenu'
import Presence from './Presence'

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
          <Presence />
          <UserMenu />
        </div>
      </header>
      <main id="main" className="main">
        <div className="container">{children}</div>
      </main>
      <footer className="footer">
        <div className="container">
          <p>
            Your tasks live in your account on the Fieldnotes server, with a copy in IndexedDB on
            this device so the board keeps working offline.
          </p>
        </div>
      </footer>
    </div>
  )
}
