import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { selectOutbox } from '../tasks/tasksSlice'
import { flushOutbox, pullRemote } from '../tasks/thunks'
import { selectSync } from './syncSlice'

function relativeTime(iso: string | null): string {
  if (!iso) return 'not yet'
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.round(seconds / 60)
  return `${minutes}m ago`
}

export default function SyncBadge() {
  const dispatch = useAppDispatch()
  const { online, syncing, lastSyncedAt, lastError } = useAppSelector(selectSync)
  const outbox = useAppSelector(selectOutbox)
  const pending = outbox.length

  const state = !online ? 'Offline' : syncing ? 'Syncing…' : pending > 0 ? `${pending} queued` : 'All changes saved'

  return (
    <div className="sync" role="status" aria-live="polite">
      <span className={`dot ${!online ? 'dot--offline' : pending > 0 ? 'dot--pending' : 'dot--ok'}`} aria-hidden="true" />
      <span className="sync__state">{state}</span>
      <span className="sync__time">last sync {relativeTime(lastSyncedAt)}</span>
      {lastError ? <span className="sync__error">{lastError}</span> : null}
      <button
        type="button"
        className="btn btn--sm"
        onClick={() => {
          void dispatch(flushOutbox())
          void dispatch(pullRemote())
        }}
        disabled={!online || syncing}
      >
        Sync now
      </button>
    </div>
  )
}
