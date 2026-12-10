import { Link, useNavigate, useParams } from 'react-router-dom'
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

  if (!task) {
    return (
      <div className="card">
        <h1>{hydrated ? 'That task is not on this device' : 'Loading task…'}</h1>
        {hydrated ? (
          <p>
            It may have been deleted here or on another device. <Link to="/">Back to the board</Link>
          </p>
        ) : null}
      </div>
    )
  }

  function handleSubmit(input: TaskInput) {
    void dispatch(saveTask(input))
    navigate('/')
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
      </div>

      <section aria-label="Edit task">
        <TaskForm
          initial={task}
          submitLabel="Save changes"
          onSubmit={handleSubmit}
          onCancel={() => navigate('/')}
        />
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
