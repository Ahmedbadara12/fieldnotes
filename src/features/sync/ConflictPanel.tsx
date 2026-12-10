import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { formatDateTime } from '../../lib/format'
import { STATUS_LABELS } from '../../data/types'
import { selectAllTasks, selectConflicts } from '../tasks/tasksSlice'
import { resolveConflict } from '../tasks/thunks'

/**
 * Shown when the server refused an edit because someone else saved first, or
 * when a pull found a newer server copy of a task this device had also changed.
 * Both versions are shown in full, because "keep mine" and "keep theirs" are
 * not meaningful choices when you cannot see what differs.
 */
export default function ConflictPanel() {
  const dispatch = useAppDispatch()
  const conflicts = useAppSelector(selectConflicts)
  const items = useAppSelector(selectAllTasks)
  const entries = Object.entries(conflicts)
  if (entries.length === 0) return null

  return (
    <section className="card conflict" aria-labelledby="conflict-heading">
      <h2 id="conflict-heading">Two versions of the same task</h2>
      <p className="muted">
        Someone else saved these while your copy still had changes waiting. Pick the version to keep;
        the other one is discarded.
      </p>
      <ul className="conflict__list">
        {entries.map(([localId, remote]) => {
          const local = items[localId]
          return (
            <li key={localId}>
              <h3>{remote.title}</h3>
              <div className="conflict__compare">
                <div>
                  <p className="conflict__label">Your version</p>
                  {local ? (
                    <>
                      <p>{local.title}</p>
                      <p className="muted">
                        {STATUS_LABELS[local.status]} · edited {formatDateTime(local.updatedAt)}
                      </p>
                      {local.notes ? <p className="muted">{local.notes}</p> : null}
                    </>
                  ) : (
                    <p className="muted">This device no longer has a copy.</p>
                  )}
                </div>
                <div>
                  <p className="conflict__label">Server version</p>
                  <p>{remote.title}</p>
                  <p className="muted">
                    {STATUS_LABELS[remote.status]} · saved {formatDateTime(remote.updatedAt)}
                  </p>
                  {remote.notes ? <p className="muted">{remote.notes}</p> : null}
                </div>
              </div>
              <div className="row">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => void dispatch(resolveConflict(localId, 'local'))}
                >
                  Keep my version
                </button>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => void dispatch(resolveConflict(localId, 'remote'))}
                >
                  Take the server version
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
