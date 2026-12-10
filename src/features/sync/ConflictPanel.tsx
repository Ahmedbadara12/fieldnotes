import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { useT } from '../../app/useT'
import { formatDateTime } from '../../lib/format'
import { selectAllTasks, selectConflicts } from '../tasks/tasksSlice'
import { resolveConflict } from '../tasks/thunks'

/**
 * Shown when the server refused an edit because someone else saved first, or
 * when a pull found a newer server copy of a task this device had also changed.
 * Both versions are shown in full, because "keep mine" and "keep theirs" are
 * not meaningful choices when you cannot see what differs.
 */
export default function ConflictPanel() {
  const t = useT()
  const locale = useAppSelector((state) => state.locale.locale)
  const dispatch = useAppDispatch()
  const conflicts = useAppSelector(selectConflicts)
  const items = useAppSelector(selectAllTasks)
  const entries = Object.entries(conflicts)
  if (entries.length === 0) return null

  return (
    <section className="card conflict" aria-labelledby="conflict-heading">
      <h2 id="conflict-heading">{t('conflict.heading')}</h2>
      <p className="muted">{t('conflict.intro')}</p>
      <ul className="conflict__list">
        {entries.map(([localId, remote]) => {
          const local = items[localId]
          return (
            <li key={localId}>
              <h3>{remote.title}</h3>
              <div className="conflict__compare">
                <div>
                  <p className="conflict__label">{t('conflict.yourVersion')}</p>
                  {local ? (
                    <>
                      <p>{local.title}</p>
                      <p className="muted">
                        {t('task.metaShort', {
                          status: t(`status.${local.status}`),
                          time: formatDateTime(local.updatedAt, locale),
                        })}
                      </p>
                      {local.notes ? <p className="muted">{local.notes}</p> : null}
                    </>
                  ) : (
                    <p className="muted">{t('conflict.noLocal')}</p>
                  )}
                </div>
                <div>
                  <p className="conflict__label">{t('conflict.serverVersion')}</p>
                  <p>{remote.title}</p>
                  <p className="muted">
                    {t('conflict.savedAt', {
                      status: t(`status.${remote.status}`),
                      time: formatDateTime(remote.updatedAt, locale),
                    })}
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
                  {t('conflict.keepMine')}
                </button>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => void dispatch(resolveConflict(localId, 'remote'))}
                >
                  {t('conflict.takeTheirs')}
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
