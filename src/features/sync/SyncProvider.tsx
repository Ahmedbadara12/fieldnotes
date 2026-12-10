import { useEffect, useRef, type ReactNode } from 'react'
import { api } from '../../app/apiClient'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { remoteAdopted, resetBoardState } from '../tasks/tasksSlice'
import { flushOutbox, hydrateBoard, pullRemote } from '../tasks/thunks'
import { subscribeToBroadcast } from './broadcast'
import { cursorAdvanced, liveCleared, onlineChanged, presenceUpdated, selectSync } from './syncSlice'

const FLUSH_INTERVAL_MS = 15_000
const PRESENCE_INTERVAL_MS = 15_000
const LONG_POLL_SECONDS = 20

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

  /**
   * The live loop: a presence heartbeat every 15 seconds, and a long poll on the
   * workspace activity feed that the server holds open for up to 20 seconds.
   * Together they are what makes a teammate's change show up while you are
   * looking at the board, without a websocket server to run or pay for.
   */
  useEffect(() => {
    if (status !== 'authenticated' || !workspaceId || !online) return
    let cancelled = false
    let since = 0
    let timer = 0

    async function beat() {
      try {
        const { present } = await api.beaconPresence(workspaceId as string)
        if (!cancelled) dispatch(presenceUpdated(present.map(({ userId, displayName }) => ({ userId, displayName }))))
      } catch {
        // Presence is best-effort; a failed heartbeat must not disturb editing.
      }
    }

    async function loop() {
      while (!cancelled) {
        try {
          const { events, cursor } = await api.listEvents(workspaceId as string, since, LONG_POLL_SECONDS)
          if (cancelled) return
          if (events.length > 0) {
            since = cursor
            dispatch(cursorAdvanced(cursor))
            // Re-read the board rather than trusting event payloads: the events
            // say what changed, the task list is the truth.
            await dispatch(pullRemote())
          }
        } catch {
          if (cancelled) return
          await new Promise((resolve) => setTimeout(resolve, 4000))
        }
      }
    }

    dispatch(liveCleared())
    void beat()
    timer = window.setInterval(() => void beat(), PRESENCE_INTERVAL_MS)
    void loop()

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [status, workspaceId, online, dispatch])

  return <>{children}</>
}
