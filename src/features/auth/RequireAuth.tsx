import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAppSelector } from '../../app/hooks'

/**
 * Gate for signed-in screens. The server is the real authority (every API call
 * checks the session); this only decides what to render while the session is
 * being checked.
 */
export default function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAppSelector((state) => state.auth.status)
  const location = useLocation()

  if (status === 'idle' || status === 'loading') {
    return <p role="status">Checking your session…</p>
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  return <>{children}</>
}
