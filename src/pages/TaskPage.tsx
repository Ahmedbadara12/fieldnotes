import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiClientError, api, type ApiComment } from '../app/apiClient'
import { useAppDispatch, useAppSelector } from '../app/hooks'
import TaskForm from '../features/tasks/TaskForm'
import { selectAllTasks } from '../features/tasks/tasksSlice'
import { deleteTask, saveTask, type TaskInput } from '../features/tasks/thunks'
import { PRIORITY_LABELS, STATUS_LABELS } from '../data/types'
import { formatDateTime } from '../lib/format'

export default function TaskPage() {
  const { id = '' } = useParams()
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
        if (!cancelled) setCommentError('Comments could not be loaded right now.')
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, remoteId, online])

  if (!task) {
    return (
      <div className="card">
        <h1>{hydrated ? 'That task is not on this board' : 'Loading task…'}</h1>
        {hydrated ? (
          <p>
            It may have been deleted here or by someone else. <Link to="/">Back to the board</Link>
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
        error instanceof ApiClientError && error.status === 401
          ? 'Your session expired. Sign in again to comment.'
          : 'That comment did not go through. Try again.',
      )
    } finally {
      setPosting(false)
    }
  }

  return (
    <div className="stack">
      <p className="muted">
        <Link to="/">Board</Link> / {task.title}
      </p>
      <div className="card">
        <h1>{task.title}</h1>
        <p className="muted">
          {STATUS_LABELS[task.status]} · {PRIORITY_LABELS[task.priority]} priority · version{' '}
          {task.version} · edited {formatDateTime(task.updatedAt)} · {task.syncState}
          {task.remoteId ? ` · remote ${task.remoteId.slice(0, 8)}` : ''}
        </p>
        {task.notes ? <p>{task.notes}</p> : null}
      </div>

      <section aria-label="Edit task">
        <TaskForm
          initial={task}
          submitLabel="Save changes"
          onSubmit={handleSubmit}
          onCancel={() => navigate('/')}
        />
      </section>

      <section className="card stack" aria-labelledby="comments-heading">
        <h2 id="comments-heading">Comments</h2>
        {!remoteId ? (
          <p className="muted">Comments unlock once this task reaches the server.</p>
        ) : (
          <>
            {comments.length === 0 ? <p className="muted">No comments yet.</p> : null}
            <ul className="comment-list">
              {comments.map((comment) => (
                <li key={comment.id}>
                  <p className="comment-list__meta">
                    {comment.authorName} · {formatDateTime(comment.createdAt)}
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
                <label htmlFor="comment">Add a comment</label>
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
                  {posting ? 'Posting…' : 'Post comment'}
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
          Delete this task
        </button>
      </div>
    </div>
  )
}
