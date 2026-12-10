import { NavLink } from 'react-router-dom'
import type { ReactNode } from 'react'
import SyncBadge from '../features/sync/SyncBadge'
import UserMenu from './UserMenu'
import Presence from './Presence'
import LanguageToggle from './LanguageToggle'
import { useT } from '../app/useT'

export default function Layout({ children }: { children: ReactNode }) {
  const t = useT()

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        {t('common.skip')}
      </a>
      <header className="header">
        <div className="container header__inner">
          <NavLink to="/" className="brand">
            <span className="brand__mark" aria-hidden="true">
              FN
            </span>
            Fieldnotes
          </NavLink>
          <nav className="nav" aria-label={t('nav.main')}>
            <NavLink to="/" end>
              {t('nav.board')}
            </NavLink>
            <NavLink to="/about">{t('nav.howItWorks')}</NavLink>
          </nav>
          <SyncBadge />
          <Presence />
          <LanguageToggle />
          <UserMenu />
        </div>
      </header>
      <main id="main" className="main">
        <div className="container">{children}</div>
      </main>
      <footer className="footer">
        <div className="container">
          <p>{t('footer.note')}</p>
        </div>
      </footer>
    </div>
  )
}
