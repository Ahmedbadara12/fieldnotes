import type { AppThunk } from '../../app/store'
import { randomId } from '../../data/board'
import { createLocalRepo, type LocalRepo } from '../../data/db'
import { apiRemote } from '../../data/remote'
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
  tasksRemoved,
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

/**
 * Each workspace keeps its own IndexedDB database, so switching boards never
 * mixes two teams' tasks on one device.
 */
const repos = new Map<string, LocalRepo>()

export function repoFor(workspaceId: string): LocalRepo {
  let repo = repos.get(workspaceId)
  if (!repo) {
    repo = createLocalRepo(`fieldnotes:${workspaceId}`)
    repos.set(workspaceId, repo)
  }
  return repo
}

function currentWorkspaceId(getState: () => { workspace: { currentId: string | null } }): string | null {
  return getState().workspace.currentId
}

/** Load the device's copy of this workspace, then reconcile with the server. */
export const hydrateBoard = (): AppThunk => async (dispatch, getState) => {
  const workspaceId = currentWorkspaceId(getState)
  if (!workspaceId) return
  const repo = repoFor(workspaceId)
  const [tasks, outbox] = await Promise.all([repo.loadTasks(), repo.loadOutbox()])
  dispatch(hydrated({ tasks, outbox }))
  await dispatch(pullRemote())
  if (outbox.length > 0) await dispatch(flushOutbox())
}

/** Persist locally first, queue the push, then try the network. */
export const saveTask =
  (input: TaskInput): AppThunk =>
  async (dispatch, getState) => {
    const workspaceId = currentWorkspaceId(getState)
    if (!workspaceId) return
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
      serverVersion: existing?.serverVersion ?? 0,
      syncState: 'pending',
    }

    dispatch(taskSaved(task))
    const repo = repoFor(workspaceId)
    const stored = getState().tasks.items[task.id]
    await repo.saveTask(stored)
    const entry = getState().tasks.outbox.find((item) => item.taskId === task.id)
    if (entry) await repo.saveOutboxEntry(entry)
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
    const workspaceId = currentWorkspaceId(getState)
    if (!workspaceId) return
    const task = getState().tasks.items[id]
    if (!task) return
    dispatch(taskRemoved(id))
    const repo = repoFor(workspaceId)
    await repo.removeTask(id)
    const entry = getState().tasks.outbox.find((item) => item.taskId === id && item.op === 'delete')
    if (entry) await repo.saveOutboxEntry(entry)
    await dispatch(flushOutbox())
  }

export const flushOutbox = (): AppThunk => async (dispatch, getState) => {
  if (flushing) return
  const before = getState()
  const workspaceId = before.workspace.currentId
  if (!workspaceId || !before.sync.online || before.tasks.outbox.length === 0) return

  flushing = true
  dispatch(syncStarted())
  const repo = repoFor(workspaceId)
  try {
    const state = getState()
    const result = await processOutbox(state.tasks.outbox, state.tasks.items, {
      repo,
      remote: apiRemote,
      workspaceId,
    })

    for (const task of result.synced) {
      dispatch(taskSynced({ id: task.id, remoteId: task.remoteId }))
      broadcastTask(task)
    }
    for (const entry of result.retried) dispatch(outboxAttempted(entry))
    for (const entry of result.abandoned) dispatch(taskErrored(entry.taskId))
    if (result.conflicts.length > 0) {
      dispatch(
        conflictsDetected(result.conflicts.map((conflict) => ({ localId: conflict.local.id, remote: conflict.remote }))),
      )
    }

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
  const workspaceId = state.workspace.currentId
  if (!workspaceId || !state.sync.online || !state.tasks.hydrated) return
  const repo = repoFor(workspaceId)
  try {
    const remoteTasks = await apiRemote.list(workspaceId)
    const pending = new Set(state.tasks.outbox.map((entry) => entry.taskId))
    const { adopted, conflicts, removed } = mergeRemote(Object.values(state.tasks.items), remoteTasks, pending)
    if (adopted.length > 0) {
      dispatch(remoteAdopted(adopted))
      for (const task of adopted) await repo.saveTask(task)
    }
    if (conflicts.length > 0) {
      dispatch(conflictsDetected(conflicts.map((conflict) => ({ localId: conflict.local.id, remote: conflict.remote }))))
    }
    if (removed.length > 0) {
      // Deleted elsewhere: drop the local copy so it cannot be pushed back.
      for (const task of removed) await repo.removeTask(task.id)
      dispatch(tasksRemoved(removed.map((task) => task.id)))
    }
  } catch (error) {
    dispatch(syncFailed(error instanceof Error ? error.message : 'Could not reach the server'))
  }
}

export const resolveConflict =
  (id: string, resolution: 'local' | 'remote'): AppThunk =>
  async (dispatch, getState) => {
    const workspaceId = currentWorkspaceId(getState)
    if (!workspaceId) return
    dispatch(conflictResolved({ id, resolution }))
    const task = getState().tasks.items[id]
    if (task) await repoFor(workspaceId).saveTask(task)
    if (resolution === 'local') await dispatch(flushOutbox())
  }

export const resetBoard = (): AppThunk => async (dispatch, getState) => {
  const workspaceId = currentWorkspaceId(getState)
  if (workspaceId) await repoFor(workspaceId).clear()
  dispatch(resetBoardState())
}
