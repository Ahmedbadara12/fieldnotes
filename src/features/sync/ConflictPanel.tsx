import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { formatDateTime } from '../../lib/format'
import { selectConflicts } from '../tasks/tasksSlice'
import { resolveConflict } from '../tasks/thunks'

export default function ConflictPanel() {
  const dispatch = useAppDispatch()
  const conflicts = useAppSelector(selectConflicts)
  const entries = Object.values(conflicts)
  if (entries.length === 0) return null

  return (
    <section className="card conflict" aria-labelledby="conflict-heading">
      <h2 id="conflict-heading">Two versions of the same task</h2>
      <p className="muted">
        Another device changed these while this one was offline. Pick the version to keep; the other
        is discarded.
      </p>
      <ul className="conflict__list">
        {entries.map((remote) => (
          <li key={remote.id}>
            <h3>{remote.title}</h3>
            <p className="muted">Server version saved {formatDateTime(remote.updatedAt)}</p>
            <div className="row">
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => void dispatch(resolveConflict(remote.id, 'local'))}
              >
                Keep this device&apos;s version
              </button>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => void dispatch(resolveConflict(remote.id, 'remote'))}
              >
                Take the server version
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
