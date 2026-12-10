import { useMemo, useState } from 'react'
import { useAppDispatch, useAppSelector } from '../app/hooks'
import ConflictPanel from '../features/sync/ConflictPanel'
import TaskColumn from '../features/tasks/TaskColumn'
import TaskForm from '../features/tasks/TaskForm'
import {
  filtersChanged,
  selectAllTasks,
  type PriorityFilter,
} from '../features/tasks/tasksSlice'
import { deleteTask, moveTask, saveTask, type TaskInput } from '../features/tasks/thunks'
import { PRIORITY_LABELS, STATUS_LABELS, type Task, type TaskStatus } from '../data/types'

const COLUMNS: TaskStatus[] = ['backlog', 'today', 'done']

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

  function handleSubmit(input: TaskInput) {
    void dispatch(saveTask(input))
    setFormOpen(false)
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{workspace?.name ?? 'Your board'}</h1>
          <p className="muted">
            {hydrated
              ? `${total} task${total === 1 ? '' : 's'} in this workspace · ${done} done${
                  workspace ? ` · ${workspace.memberCount} member${workspace.memberCount === 1 ? '' : 's'} · you are ${workspace.role}` : ''
                }`
              : 'Loading this board…'}
          </p>
        </div>
        <div className="row">
          <div className="field">
            <label className="sr-only" htmlFor="board-search">
              Search tasks
            </label>
            <input
              id="board-search"
              className="input"
              type="search"
              placeholder="Search tasks"
              value={query}
              onChange={(event) => dispatch(filtersChanged({ query: event.target.value }))}
            />
          </div>
          <div className="field">
            <label className="sr-only" htmlFor="board-priority">
              Filter by priority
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
              <option value="all">All priorities</option>
              {([2, 1, 0] as const).map((value) => (
                <option key={value} value={String(value)}>
                  {PRIORITY_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn btn--primary" onClick={() => setFormOpen(true)}>
            New task
          </button>
        </div>
      </div>

      <ConflictPanel />

      {/* Drag and drop is silent to a screen reader; the move buttons report here. */}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      {formOpen ? (
        <section aria-label="New task">
          <TaskForm submitLabel="Add task" onSubmit={handleSubmit} onCancel={() => setFormOpen(false)} />
        </section>
      ) : null}

      <div className="board">
        {COLUMNS.map((status) => (
          <TaskColumn
            key={status}
            status={status}
            tasks={groups[status]}
            onMove={(id, next) => {
              setAnnouncement(`${items[id]?.title ?? 'Task'} moved to ${STATUS_LABELS[next]}`)
              void dispatch(moveTask(id, next))
            }}
            onDelete={(id) => {
              setAnnouncement(`${items[id]?.title ?? 'Task'} deleted`)
              void dispatch(deleteTask(id))
            }}
            onDropTask={(id, next) => {
              setAnnouncement(`${items[id]?.title ?? 'Task'} moved to ${STATUS_LABELS[next]}`)
              void dispatch(moveTask(id, next))
            }}
          />
        ))}
      </div>

      <p className="muted">
        Drag a card between columns, or use the arrow buttons on each card. {STATUS_LABELS.done} tasks
        stay on the board until you delete them.
      </p>
    </div>
  )
}
