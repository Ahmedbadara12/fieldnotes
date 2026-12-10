import { useEffect, useRef, type ReactNode } from 'react'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { remoteAdopted, resetBoardState } from '../tasks/tasksSlice'
import { flushOutbox, hydrateBoard, pullRemote } from '../tasks/thunks'
import { subscribeToBroadcast } from './broadcast'
import { onlineChanged, selectSync } from './syncSlice'

const FLUSH_INTERVAL_MS = 15_000

/**
 * Owns everything that is not a pure render: hydration from IndexedDB, the
 * online/offline signal, the retry timer, cross-tab updates, and a pull when the
 * tab becomes visible again.
 */
export default function SyncProvider({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch()
  const { online } = useAppSelector(selectSync)
  const status = useAppSelector((state) => state.auth.status)
  const workspaceId = useAppSelector((state) => state.workspace.currentId)
  const hydratedFor = useRef<string | null>(null)

  // Load this workspace's cached board once the session is known. Switching
  // workspaces clears the in-memory board before the next one loads, so one
  // team's tasks never flash up on another team's screen.
  useEffect(() => {
    if (status !== 'authenticated' || !workspaceId) return
    if (hydratedFor.current === workspaceId) return
    hydratedFor.current = workspaceId
    dispatch(resetBoardState())
    void dispatch(hydrateBoard())
  }, [status, workspaceId, dispatch])

  useEffect(() => {
    function handleOnline() {
      dispatch(onlineChanged(true))
      void dispatch(flushOutbox())
      void dispatch(pullRemote())
    }
    function handleOffline() {
      dispatch(onlineChanged(false))
    }
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [dispatch])

  useEffect(() => {
    const timer = window.setInterval(() => {
      void dispatch(flushOutbox())
    }, FLUSH_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [dispatch])

  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        void dispatch(flushOutbox())
        void dispatch(pullRemote())
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [dispatch])

  useEffect(() => {
    return subscribeToBroadcast((task) => {
      dispatch(remoteAdopted([{ ...task, syncState: 'synced' }]))
    })
  }, [dispatch])

  useEffect(() => {
    if (online) void dispatch(flushOutbox())
  }, [online, dispatch])

  return <>{children}</>
}
