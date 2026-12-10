import type { AppThunk } from '../../app/store'
import { getBoardId, randomId } from '../../data/board'
import { localRepo } from '../../data/db'
import { httpRemote } from '../../data/remote'
import { mergeRemote, processOutbox } from '../../data/syncEngine'
import type { Priority, Task, TaskStatus } from '../../data/types'
import { broadcastTask } from '../sync/broadcast'
import { syncFailed, syncFinished, syncStarted } from '../sync/syncSlice'
import {
  conflictResolved,
  conflictsDetected,
  hydrated,
  outboxAttempted,
  outboxCleared,
  remoteAdopted,
  resetBoardState,
  taskErrored,
  taskRemoved,
  taskSaved,
  taskSynced,
} from './tasksSlice'

export interface TaskInput {
  id?: string
  title: string
  notes: string
  status: TaskStatus
  priority: Priority
}

let flushing = false

/** Load the device's copy of the board, then try to reconcile with the server. */
export const hydrateBoard = (): AppThunk => async (dispatch) => {
  const [tasks, outbox] = await Promise.all([localRepo.loadTasks(), localRepo.loadOutbox()])
  dispatch(hydrated({ tasks, outbox }))
  await dispatch(pullRemote())
  if (outbox.length > 0) await dispatch(flushOutbox())
}

/** Persist locally first, queue the push, then try the network. */
export const saveTask =
  (input: TaskInput): AppThunk =>
  async (dispatch, getState) => {
    const existing = input.id ? getState().tasks.items[input.id] : undefined
    const task: Task = {
      id: existing?.id ?? randomId(),
      remoteId: existing?.remoteId,
      title: input.title.trim(),
      notes: input.notes.trim(),
      status: input.status,
      priority: input.priority,
      updatedAt: new Date().toISOString(),
      version: existing?.version ?? 0,
      syncState: 'pending',
    }

    dispatch(taskSaved(task))
    const stored = getState().tasks.items[task.id]
    await localRepo.saveTask(stored)
    const entry = getState().tasks.outbox.find((item) => item.taskId === task.id)
    if (entry) await localRepo.saveOutboxEntry(entry)
    broadcastTask(stored)
    await dispatch(flushOutbox())
  }

export const moveTask =
  (id: string, status: TaskStatus): AppThunk =>
  async (dispatch, getState) => {
    const task = getState().tasks.items[id]
    if (!task) return
    await dispatch(saveTask({ ...task, id, status }))
  }

export const deleteTask =
  (id: string): AppThunk =>
  async (dispatch, getState) => {
    const task = getState().tasks.items[id]
    if (!task) return
    dispatch(taskRemoved(id))
    await localRepo.removeTask(id)
    const entry = getState().tasks.outbox.find((item) => item.taskId === id && item.op === 'delete')
    if (entry) await localRepo.saveOutboxEntry(entry)
    await dispatch(flushOutbox())
  }

export const flushOutbox = (): AppThunk => async (dispatch, getState) => {
  if (flushing) return
  const before = getState()
  if (!before.sync.online || before.tasks.outbox.length === 0) return

  flushing = true
  dispatch(syncStarted())
  try {
    const state = getState()
    const result = await processOutbox(state.tasks.outbox, state.tasks.items, {
      repo: localRepo,
      remote: httpRemote,
      boardId: getBoardId(),
    })

    for (const task of result.synced) {
      dispatch(taskSynced({ id: task.id, remoteId: task.remoteId }))
      broadcastTask(task)
    }
    for (const entry of result.retried) dispatch(outboxAttempted(entry))
    for (const entry of result.abandoned) dispatch(taskErrored(entry.taskId))

    const stillQueued = new Set(result.retried.map((entry) => entry.id))
    for (const entry of getState().tasks.outbox) {
      if (!stillQueued.has(entry.id)) dispatch(outboxCleared(entry.id))
    }

    dispatch(syncFinished({ at: new Date().toISOString() }))
  } catch (error) {
    dispatch(syncFailed(error instanceof Error ? error.message : 'Sync failed'))
  } finally {
    flushing = false
  }
}

export const pullRemote = (): AppThunk => async (dispatch, getState) => {
  const state = getState()
  if (!state.sync.online || !state.tasks.hydrated) return
  try {
    const remoteTasks = await httpRemote.list(getBoardId())
    const pending = new Set(state.tasks.outbox.map((entry) => entry.taskId))
    const { adopted, conflicts } = mergeRemote(Object.values(state.tasks.items), remoteTasks, pending)
    if (adopted.length > 0) {
      dispatch(remoteAdopted(adopted))
      for (const task of adopted) await localRepo.saveTask(task)
    }
    if (conflicts.length > 0) dispatch(conflictsDetected(conflicts.map((conflict) => conflict.remote)))
  } catch (error) {
    dispatch(syncFailed(error instanceof Error ? error.message : 'Could not reach the server'))
  }
}

export const resolveConflict =
  (id: string, resolution: 'local' | 'remote'): AppThunk =>
  async (dispatch, getState) => {
    dispatch(conflictResolved({ id, resolution }))
    const task = getState().tasks.items[id]
    if (task) await localRepo.saveTask(task)
    if (resolution === 'local') await dispatch(flushOutbox())
  }

export const resetBoard = (): AppThunk => async (dispatch) => {
  await localRepo.clear()
  dispatch(resetBoardState())
}
