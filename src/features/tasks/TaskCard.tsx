import { Link } from 'react-router-dom'
import { useAppSelector } from '../../app/hooks'
import { useT } from '../../app/useT'
import type { MessageKey } from '../../lib/i18n'
import type { Task, TaskStatus } from '../../data/types'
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

const SYNC_KEY: Record<Task['syncState'], MessageKey> = {
  synced: 'card.synced',
  pending: 'card.pending',
  conflict: 'card.conflict',
  error: 'card.error',
}

const PRIORITY_KEY: Record<Task['priority'], MessageKey> = {
  0: 'priority.low',
  1: 'priority.normal',
  2: 'priority.high',
}

export default function TaskCard({ task, onMove, onDelete, onDragStart }: Props) {
  const t = useT()
  const locale = useAppSelector((state) => state.locale.locale)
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
        <span className={`pill pill--p${task.priority}`}>{t(PRIORITY_KEY[task.priority])}</span>
      </div>
      {task.notes ? <p className="task__notes">{task.notes}</p> : null}
      <p className="task__meta">
        <span className={`pill pill--${task.syncState}`}>{t(SYNC_KEY[task.syncState])}</span>
        <span className="muted">{t('card.edited', { time: formatDateTime(task.updatedAt, locale) })}</span>
      </p>
      <div className="row task__actions">
        {previous ? (
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => onMove(task.id, previous)}
            aria-label={t('card.moveTo', { title: task.title, status: t(`status.${previous}`) })}
          >
            {/* Arrows point with the reading direction, so they are set per locale. */}
            {locale === 'ar' ? '→' : '←'} {t(`status.${previous}`)}
          </button>
        ) : null}
        {next ? (
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => onMove(task.id, next)}
            aria-label={t('card.moveTo', { title: task.title, status: t(`status.${next}`) })}
          >
            {t(`status.${next}`)} {locale === 'ar' ? '←' : '→'}
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn--sm btn--danger"
          onClick={() => onDelete(task.id)}
          aria-label={t('card.delete', { title: task.title })}
        >
          {t('card.deleteShort')}
        </button>
      </div>
    </article>
  )
}
