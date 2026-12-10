import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiClientError, api, type ApiComment } from '../app/apiClient'
import { useAppDispatch, useAppSelector } from '../app/hooks'
import { useT } from '../app/useT'
import TaskForm from '../features/tasks/TaskForm'
import { selectAllTasks } from '../features/tasks/tasksSlice'
import { deleteTask, saveTask, type TaskInput } from '../features/tasks/thunks'
import type { MessageKey } from '../lib/i18n'
import { formatDateTime } from '../lib/format'

const SYNC_KEY: Record<string, MessageKey> = {
  synced: 'card.synced',
  pending: 'card.pending',
  conflict: 'card.conflict',
  error: 'card.error',
}

const PRIORITY_KEY: Record<0 | 1 | 2, MessageKey> = {
  0: 'priority.low',
  1: 'priority.normal',
  2: 'priority.high',
}

export default function TaskPage() {
  const t = useT()
  const { id = '' } = useParams()
  const locale = useAppSelector((state) => state.locale.locale)
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const task = useAppSelector(selectAllTasks)[id]
  const hydrated = useAppSelector((state) => state.tasks.hydrated)
  const workspaceId = useAppSelector((state) => state.workspace.currentId)
  const online = useAppSelector((state) => state.sync.online)

  const [comments, setComments] = useState<ApiComment[]>([])
  const [draft, setDraft] = useState('')
  const [commentError, setCommentError] = useState<string | null>(null)
  const [posting, setPosting] = useState(false)

  const remoteId = task?.remoteId

  useEffect(() => {
    if (!workspaceId || !remoteId || !online) return
    let cancelled = false
    api
      .listComments(workspaceId, remoteId)
      .then((result) => {
        if (!cancelled) setComments(result.comments)
      })
      .catch(() => {
        if (!cancelled) setCommentError(t('task.errLoadComments'))
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, remoteId, online, t])

  if (!task) {
    return (
      <div className="card">
        <h1>{hydrated ? t('task.notFound') : t('task.loading')}</h1>
        {hydrated ? (
          <p>
            {t('task.notFoundBody')} <Link to="/">{t('task.backToBoard')}</Link>
          </p>
        ) : null}
      </div>
    )
  }

  function handleSubmit(input: TaskInput) {
    void dispatch(saveTask(input))
    navigate('/')
  }

  async function postComment(event: React.FormEvent) {
    event.preventDefault()
    const body = draft.trim()
    if (!body || !workspaceId || !remoteId) return
    setPosting(true)
    setCommentError(null)
    try {
      const { comment } = await api.addComment(workspaceId, remoteId, body)
      setComments((current) => [...current, comment])
      setDraft('')
    } catch (error) {
      setCommentError(
        error instanceof ApiClientError && error.status === 401 ? t('task.errSession') : t('task.errComment'),
      )
    } finally {
      setPosting(false)
    }
  }

  return (
    <div className="stack">
      <p className="muted">
        <Link to="/">{t('task.breadcrumb')}</Link> / {task.title}
      </p>
      <div className="card">
        <h1>{task.title}</h1>
        <p className="muted">
          {t('task.meta', {
            status: t(`status.${task.status}`),
            priority: t(PRIORITY_KEY[task.priority]),
            version: task.version,
            time: formatDateTime(task.updatedAt, locale),
            sync: t(SYNC_KEY[task.syncState] ?? 'card.synced'),
          })}
          {task.remoteId ? ` · ${t('task.remote', { id: task.remoteId.slice(0, 8) })}` : ''}
        </p>
        {task.notes ? <p>{task.notes}</p> : null}
      </div>

      <section aria-label={t('task.editRegion')}>
        <TaskForm
          initial={task}
          submitLabel={t('form.save')}
          onSubmit={handleSubmit}
          onCancel={() => navigate('/')}
        />
      </section>

      <section className="card stack" aria-labelledby="comments-heading">
        <h2 id="comments-heading">{t('task.comments')}</h2>
        {!remoteId ? (
          <p className="muted">{t('task.commentsLocked')}</p>
        ) : (
          <>
            {comments.length === 0 ? <p className="muted">{t('task.noComments')}</p> : null}
            <ul className="comment-list">
              {comments.map((comment) => (
                <li key={comment.id}>
                  <p className="comment-list__meta">
                    {comment.authorName} · {formatDateTime(comment.createdAt, locale)}
                  </p>
                  <p>{comment.body}</p>
                </li>
              ))}
            </ul>
            <form onSubmit={postComment} className="stack">
              {commentError ? (
                <p className="alert alert--error" role="alert">
                  {commentError}
                </p>
              ) : null}
              <div className="field">
                <label htmlFor="comment">{t('task.addComment')}</label>
                <textarea
                  id="comment"
                  className="input"
                  rows={3}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  disabled={!online}
                />
              </div>
              <div className="row">
                <button type="submit" className="btn btn--primary" disabled={posting || !draft.trim()}>
                  {posting ? t('task.posting') : t('task.postComment')}
                </button>
              </div>
            </form>
          </>
        )}
      </section>

      <div className="row">
        <button
          type="button"
          className="btn btn--danger"
          onClick={() => {
            void dispatch(deleteTask(task.id))
            navigate('/')
          }}
        >
          {t('task.delete')}
        </button>
      </div>
    </div>
  )
}
