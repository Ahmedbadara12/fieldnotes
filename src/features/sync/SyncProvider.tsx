import { useEffect, type ReactNode } from 'react'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { remoteAdopted } from '../tasks/tasksSlice'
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

  useEffect(() => {
    void dispatch(hydrateBoard())
  }, [dispatch])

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
