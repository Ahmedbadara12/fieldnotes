import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { useT } from '../../app/useT'
import { selectOutbox } from '../tasks/tasksSlice'
import { flushOutbox, pullRemote } from '../tasks/thunks'
import { selectSync } from './syncSlice'

export default function SyncBadge() {
  const t = useT()
  const dispatch = useAppDispatch()
  const { online, syncing, lastSyncedAt, lastError } = useAppSelector(selectSync)
  const outbox = useAppSelector(selectOutbox)
  const pending = outbox.length

  function relativeTime(iso: string | null): string {
    if (!iso) return t('sync.never')
    const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
    if (seconds < 60) return t('sync.secondsAgo', { count: seconds })
    return t('sync.minutesAgo', { count: Math.round(seconds / 60) })
  }

  const state = !online
    ? t('sync.offline')
    : syncing
      ? t('sync.syncing')
      : pending > 0
        ? t('sync.queued', { count: pending })
        : t('sync.allSaved')

  return (
    <div className="sync" role="status" aria-live="polite">
      <span className={`dot ${!online ? 'dot--offline' : pending > 0 ? 'dot--pending' : 'dot--ok'}`} aria-hidden="true" />
      <span className="sync__state">{state}</span>
      <span className="sync__time">{t('sync.lastSync', { time: relativeTime(lastSyncedAt) })}</span>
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
        {t('sync.now')}
      </button>
    </div>
  )
}
