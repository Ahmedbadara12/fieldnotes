import { useMemo, useState } from 'react'
import { useAppDispatch, useAppSelector } from '../app/hooks'
import { useT } from '../app/useT'
import ConflictPanel from '../features/sync/ConflictPanel'
import TaskColumn from '../features/tasks/TaskColumn'
import TaskForm from '../features/tasks/TaskForm'
import {
  filtersChanged,
  selectAllTasks,
  type PriorityFilter,
} from '../features/tasks/tasksSlice'
import { deleteTask, moveTask, saveTask, type TaskInput } from '../features/tasks/thunks'
import type { MessageKey } from '../lib/i18n'
import type { Task, TaskStatus } from '../data/types'

const COLUMNS: TaskStatus[] = ['backlog', 'today', 'done']

const PRIORITY_KEY: Record<0 | 1 | 2, MessageKey> = {
  0: 'priority.low',
  1: 'priority.normal',
  2: 'priority.high',
}

function groupTasks(tasks: Task[], query: string, priority: PriorityFilter) {
  const term = query.trim().toLowerCase()
  const visible = tasks
    .filter((task) => (priority === 'all' ? true : task.priority === priority))
    .filter((task) =>
      term ? task.title.toLowerCase().includes(term) || task.notes.toLowerCase().includes(term) : true,
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

  return COLUMNS.reduce<Record<TaskStatus, Task[]>>(
    (groups, status) => {
      groups[status] = visible.filter((task) => task.status === status)
      return groups
    },
    { backlog: [], today: [], done: [] },
  )
}

export default function BoardPage() {
  const t = useT()
  const dispatch = useAppDispatch()
  const items = useAppSelector(selectAllTasks)
  const hydrated = useAppSelector((state) => state.tasks.hydrated)
  const query = useAppSelector((state) => state.tasks.query)
  const priority = useAppSelector((state) => state.tasks.priority)
  const [formOpen, setFormOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const workspace = useAppSelector((state) =>
    state.auth.workspaces.find((item) => item.id === state.workspace.currentId),
  )

  const tasks = useMemo(() => Object.values(items), [items])
  const groups = useMemo(() => groupTasks(tasks, query, priority), [tasks, query, priority])
  const total = tasks.length
  const done = groups.done.length

  const summaryParts = [
    t(total === 1 ? 'board.taskOne' : 'board.taskMany', { count: total }),
    t('board.doneCount', { count: done }),
  ]
  if (workspace) {
    summaryParts.push(
      t(workspace.memberCount === 1 ? 'board.memberOne' : 'board.memberMany', { count: workspace.memberCount }),
    )
    summaryParts.push(
      t('board.youAre', {
        role: workspace.role === 'owner' ? t('board.roleOwner') : t('board.roleMember'),
      }),
    )
  }
  const summary = hydrated ? summaryParts.join(' · ') : t('board.loading')

  function handleSubmit(input: TaskInput) {
    void dispatch(saveTask(input))
    setFormOpen(false)
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{workspace?.name ?? t('board.fallbackTitle')}</h1>
          <p className="muted">{summary}</p>
        </div>
        <div className="row">
          <div className="field">
            <label className="sr-only" htmlFor="board-search">
              {t('board.search')}
            </label>
            <input
              id="board-search"
              className="input"
              type="search"
              placeholder={t('board.search')}
              value={query}
              onChange={(event) => dispatch(filtersChanged({ query: event.target.value }))}
            />
          </div>
          <div className="field">
            <label className="sr-only" htmlFor="board-priority">
              {t('board.filterPriority')}
            </label>
            <select
              id="board-priority"
              className="select"
              value={String(priority)}
              onChange={(event) =>
                dispatch(
                  filtersChanged({
                    priority: event.target.value === 'all' ? 'all' : (Number(event.target.value) as 0 | 1 | 2),
                  }),
                )
              }
            >
              <option value="all">{t('board.allPriorities')}</option>
              {([2, 1, 0] as const).map((value) => (
                <option key={value} value={String(value)}>
                  {t(PRIORITY_KEY[value])}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn btn--primary" onClick={() => setFormOpen(true)}>
            {t('board.newTask')}
          </button>
        </div>
      </div>

      <ConflictPanel />

      {/* Drag and drop is silent to a screen reader; the move buttons report here. */}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      {formOpen ? (
        <section aria-label={t('board.newTaskRegion')}>
          <TaskForm submitLabel={t('form.add')} onSubmit={handleSubmit} onCancel={() => setFormOpen(false)} />
        </section>
      ) : null}

      <div className="board">
        {COLUMNS.map((status) => (
          <TaskColumn
            key={status}
            status={status}
            tasks={groups[status]}
            onMove={(id, next) => {
              setAnnouncement(
                t('board.moved', { title: items[id]?.title ?? t('board.taskFallback'), status: t(`status.${next}`) }),
              )
              void dispatch(moveTask(id, next))
            }}
            onDelete={(id) => {
              setAnnouncement(t('board.deleted', { title: items[id]?.title ?? t('board.taskFallback') }))
              void dispatch(deleteTask(id))
            }}
            onDropTask={(id, next) => {
              setAnnouncement(
                t('board.moved', { title: items[id]?.title ?? t('board.taskFallback'), status: t(`status.${next}`) }),
              )
              void dispatch(moveTask(id, next))
            }}
          />
        ))}
      </div>

      <p className="muted">{t('board.help')}</p>
    </div>
  )
}
