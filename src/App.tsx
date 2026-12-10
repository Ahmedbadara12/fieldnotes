import { Suspense, lazy } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import ErrorBoundary from './components/ErrorBoundary'
import AuthBootstrap from './app/AuthBootstrap'
import RouteAnnouncer from './components/RouteAnnouncer'
import LocaleSync from './features/locale/LocaleSync'
import RequireAuth from './features/auth/RequireAuth'
import SyncProvider from './features/sync/SyncProvider'

const BoardPage = lazy(() => import('./pages/BoardPage'))
const TaskPage = lazy(() => import('./pages/TaskPage'))
const AboutPage = lazy(() => import('./pages/AboutPage'))
const LoginPage = lazy(() => import('./pages/LoginPage'))
const RegisterPage = lazy(() => import('./pages/RegisterPage'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <LocaleSync />
        <AuthBootstrap />
        <RouteAnnouncer />
        <SyncProvider>
          <Layout>
            <Suspense fallback={<p role="status">Loading…</p>}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route
                  path="/"
                  element={
                    <RequireAuth>
                      <BoardPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/task/:id"
                  element={
                    <RequireAuth>
                      <TaskPage />
                    </RequireAuth>
                  }
                />
                <Route path="/about" element={<AboutPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </Layout>
        </SyncProvider>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
