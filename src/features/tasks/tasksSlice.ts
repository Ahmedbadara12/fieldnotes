import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { randomId } from '../../data/board'
import type { OutboxEntry, OutboxOp, Priority, Task, TaskStatus } from '../../data/types'
import type { RootState } from '../../app/store'

export type PriorityFilter = 'all' | Priority

export interface TasksState {
  items: Record<string, Task>
  outbox: OutboxEntry[]
  /** Remote copies that lost a merge and are waiting for the user's decision. */
  conflicts: Record<string, Task>
  hydrated: boolean
  query: string
  priority: PriorityFilter
}

export const initialTasksState: TasksState = {
  items: {},
  outbox: [],
  conflicts: {},
  hydrated: false,
  query: '',
  priority: 'all',
}

function queueEntry(state: TasksState, taskId: string, op: OutboxOp): void {
  const now = Date.now()
  const existingIndex = state.outbox.findIndex((entry) => entry.taskId === taskId)
  // Collapse queued work per task: a create followed by three edits is still one
  // create, and a delete supersedes everything before it.
  if (existingIndex >= 0) {
    const existing = state.outbox[existingIndex]
    if (op === 'delete' || existing.op === 'create') {
      state.outbox[existingIndex] = { ...existing, op: existing.op === 'create' && op !== 'delete' ? 'create' : op }
      return
    }
    state.outbox[existingIndex] = { ...existing, op, attempts: 0, nextAttemptAt: now, queuedAt: now }
    return
  }
  state.outbox.push({ id: randomId(), taskId, op, attempts: 0, nextAttemptAt: now, queuedAt: now })
}

const tasksSlice = createSlice({
  name: 'tasks',
  initialState: initialTasksState,
  reducers: {
    hydrated(state, action: PayloadAction<{ tasks: Task[]; outbox: OutboxEntry[] }>) {
      state.items = Object.fromEntries(action.payload.tasks.map((task) => [task.id, task]))
      state.outbox = action.payload.outbox
      state.hydrated = true
    },
    taskSaved(state, action: PayloadAction<Task>) {
      const incoming = action.payload
      const existing = state.items[incoming.id]
      const task: Task = existing
        ? { ...incoming, version: existing.version + 1, syncState: 'pending' }
        : { ...incoming, version: 1, syncState: 'pending' }
      state.items[task.id] = task
      queueEntry(state, task.id, task.remoteId ? 'update' : 'create')
    },
    taskMoved(state, action: PayloadAction<{ id: string; status: TaskStatus }>) {
      const task = state.items[action.payload.id]
      if (!task) return
      task.status = action.payload.status
      task.updatedAt = new Date().toISOString()
      task.version += 1
      task.syncState = 'pending'
      queueEntry(state, task.id, task.remoteId ? 'update' : 'create')
    },
    taskRemoved(state, action: PayloadAction<string>) {
      const task = state.items[action.payload]
      if (!task) return
      delete state.items[action.payload]
      delete state.conflicts[action.payload]
      state.outbox = state.outbox.filter((entry) => entry.taskId !== action.payload)
      if (task.remoteId) {
        const now = Date.now()
        state.outbox.push({
          id: randomId(),
          taskId: task.id,
          op: 'delete',
          attempts: 0,
          nextAttemptAt: now,
          queuedAt: now,
        })
      }
    },
    outboxAttempted(state, action: PayloadAction<{ id: string; attempts: number; nextAttemptAt: number }>) {
      const entry = state.outbox.find((item) => item.id === action.payload.id)
      if (!entry) return
      entry.attempts = action.payload.attempts
      entry.nextAttemptAt = action.payload.nextAttemptAt
    },
    outboxCleared(state, action: PayloadAction<string>) {
      state.outbox = state.outbox.filter((entry) => entry.id !== action.payload)
    },
    taskSynced(state, action: PayloadAction<{ id: string; remoteId?: string }>) {
      const task = state.items[action.payload.id]
      if (!task) return
      task.syncState = 'synced'
      if (action.payload.remoteId) task.remoteId = action.payload.remoteId
    },
    taskErrored(state, action: PayloadAction<string>) {
      const task = state.items[action.payload]
      if (task) task.syncState = 'error'
      state.outbox = state.outbox.filter((entry) => entry.taskId !== action.payload)
    },
    remoteAdopted(state, action: PayloadAction<Task[]>) {
      for (const task of action.payload) {
        state.items[task.id] = task
        delete state.conflicts[task.id]
      }
    },
    tasksRemoved(state, action: PayloadAction<string[]>) {
      for (const id of action.payload) {
        delete state.items[id]
        delete state.conflicts[id]
        state.outbox = state.outbox.filter((entry) => entry.taskId !== id)
      }
    },
    conflictsDetected(state, action: PayloadAction<{ localId: string; remote: Task }[]>) {
      for (const { localId, remote } of action.payload) {
        // Keyed by the local id: a task created on this device has a different
        // id from the server's, and the panel has to resolve the local one.
        state.conflicts[localId] = remote
        const local = state.items[localId]
        if (local) local.syncState = 'conflict'
      }
    },
    conflictResolved(state, action: PayloadAction<{ id: string; resolution: 'local' | 'remote' }>) {
      const remote = state.conflicts[action.payload.id]
      delete state.conflicts[action.payload.id]
      if (!remote) return
      const localId = action.payload.id
      if (action.payload.resolution === 'remote') {
        state.items[localId] = { ...remote, id: localId, syncState: 'synced' }
        state.outbox = state.outbox.filter((entry) => entry.taskId !== localId)
        return
      }
      const local = state.items[localId]
      if (local) {
        local.syncState = 'pending'
        local.updatedAt = new Date().toISOString()
        local.version += 1
        // Take the server's version number so the next push is allowed to
        // overwrite the copy that caused the conflict in the first place.
        local.serverVersion = remote.version
        queueEntry(state, local.id, 'update')
      }
    },
    filtersChanged(state, action: PayloadAction<{ query?: string; priority?: PriorityFilter }>) {
      if (action.payload.query !== undefined) state.query = action.payload.query
      if (action.payload.priority !== undefined) state.priority = action.payload.priority
    },
    resetBoardState() {
      return { ...initialTasksState, hydrated: true }
    },
  },
})

export const {
  hydrated,
  taskSaved,
  taskMoved,
  taskRemoved,
  outboxAttempted,
  outboxCleared,
  taskSynced,
  taskErrored,
  remoteAdopted,
  tasksRemoved,
  conflictsDetected,
  conflictResolved,
  filtersChanged,
  resetBoardState,
} = tasksSlice.actions

export const selectTasksState = (state: RootState) => state.tasks
export const selectAllTasks = (state: RootState) => state.tasks.items
export const selectOutbox = (state: RootState) => state.tasks.outbox
export const selectConflicts = (state: RootState) => state.tasks.conflicts

export const selectVisibleTasks = (state: RootState): Task[] => {
  const { items, query, priority } = state.tasks
  const term = query.trim().toLowerCase()
  return Object.values(items)
    .filter((task) => (priority === 'all' ? true : task.priority === priority))
    .filter((task) =>
      term ? task.title.toLowerCase().includes(term) || task.notes.toLowerCase().includes(term) : true,
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export const selectTasksByStatus = (state: RootState, status: TaskStatus): Task[] =>
  selectVisibleTasks(state).filter((task) => task.status === status)

export const selectTaskById = (state: RootState, id: string): Task | undefined => state.tasks.items[id]

export default tasksSlice.reducer
