import { Suspense, lazy } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import ErrorBoundary from './components/ErrorBoundary'
import SyncProvider from './features/sync/SyncProvider'

const BoardPage = lazy(() => import('./pages/BoardPage'))
const TaskPage = lazy(() => import('./pages/TaskPage'))
const AboutPage = lazy(() => import('./pages/AboutPage'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <SyncProvider>
          <Layout>
            <Suspense fallback={<p role="status">Loading board…</p>}>
              <Routes>
                <Route path="/" element={<BoardPage />} />
                <Route path="/task/:id" element={<TaskPage />} />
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
