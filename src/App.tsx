import { Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import ErrorBoundary from './components/ErrorBoundary'
import AuthBootstrap from './app/AuthBootstrap'
import RouteAnnouncer from './components/RouteAnnouncer'
import LocaleSync from './features/locale/LocaleSync'
import RequireAuth from './features/auth/RequireAuth'
import SyncProvider from './features/sync/SyncProvider'
import { lazyWithRetry } from './lib/chunkReload'

const BoardPage = lazyWithRetry(() => import('./pages/BoardPage'))
const TaskPage = lazyWithRetry(() => import('./pages/TaskPage'))
const AboutPage = lazyWithRetry(() => import('./pages/AboutPage'))
const LoginPage = lazyWithRetry(() => import('./pages/LoginPage'))
const RegisterPage = lazyWithRetry(() => import('./pages/RegisterPage'))
const NotFoundPage = lazyWithRetry(() => import('./pages/NotFoundPage'))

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
