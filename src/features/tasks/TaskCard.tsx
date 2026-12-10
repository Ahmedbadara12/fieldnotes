import { Link } from 'react-router-dom'
import { PRIORITY_LABELS, STATUS_LABELS, type Task, type TaskStatus } from '../../data/types'
import { formatDateTime } from '../../lib/format'

interface Props {
  task: Task
  onMove: (id: string, status: TaskStatus) => void
  onDelete: (id: string) => void
  onDragStart: (id: string) => void
}

const NEXT: Record<TaskStatus, TaskStatus | null> = {
  backlog: 'today',
  today: 'done',
  done: null,
}

const PREVIOUS: Record<TaskStatus, TaskStatus | null> = {
  backlog: null,
  today: 'backlog',
  done: 'today',
}

const SYNC_LABEL: Record<Task['syncState'], string> = {
  synced: 'Synced',
  pending: 'Queued',
  conflict: 'Conflict',
  error: 'Not synced',
}

export default function TaskCard({ task, onMove, onDelete, onDragStart }: Props) {
  const next = NEXT[task.status]
  const previous = PREVIOUS[task.status]

  return (
    <article
      className="card task"
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', task.id)
        event.dataTransfer.effectAllowed = 'move'
        onDragStart(task.id)
      }}
      aria-labelledby={`task-${task.id}-title`}
    >
      <div className="task__head">
        <h3 id={`task-${task.id}-title`}>
          <Link to={`/task/${task.id}`}>{task.title}</Link>
        </h3>
        <span className={`pill pill--p${task.priority}`}>{PRIORITY_LABELS[task.priority]}</span>
      </div>
      {task.notes ? <p className="task__notes">{task.notes}</p> : null}
      <p className="task__meta">
        <span className={`pill pill--${task.syncState}`}>{SYNC_LABEL[task.syncState]}</span>
        <span className="muted">edited {formatDateTime(task.updatedAt)}</span>
      </p>
      <div className="row task__actions">
        {previous ? (
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => onMove(task.id, previous)}
            aria-label={`Move ${task.title} to ${STATUS_LABELS[previous]}`}
          >
            ← {STATUS_LABELS[previous]}
          </button>
        ) : null}
        {next ? (
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => onMove(task.id, next)}
            aria-label={`Move ${task.title} to ${STATUS_LABELS[next]}`}
          >
            {STATUS_LABELS[next]} →
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn--sm btn--danger"
          onClick={() => onDelete(task.id)}
          aria-label={`Delete ${task.title}`}
        >
          Delete
        </button>
      </div>
    </article>
  )
}
