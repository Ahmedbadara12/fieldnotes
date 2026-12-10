import { ApiClientError, api, type ApiTask } from '../app/apiClient'
import type { Priority, Task, TaskStatus } from './types'

/**
 * The remote side of the sync engine.
 *
 * Fieldnotes keeps the device as the source of truth for editing (IndexedDB +
 * outbox) and uses the server for sharing and durability. That split is why
 * this interface is small and why every call carries the workspace it belongs
 * to: the server enforces membership, and a 404 here means "not your board".
 */
export interface RemoteApi {
  create(task: Task, workspaceId: string): Promise<{ remoteId: string; serverVersion: number }>
  update(remoteId: string, task: Task, workspaceId: string): Promise<{ serverVersion: number }>
  remove(remoteId: string, workspaceId: string): Promise<void>
  list(workspaceId: string): Promise<Task[]>
}

/** The server rejected the edit because someone else moved the task on first. */
export class ConflictError extends Error {
  readonly remote: Task

  constructor(remote: Task) {
    super('Someone else changed this task first')
    this.name = 'ConflictError'
    this.remote = remote
  }
}

const PRIORITY_TO_API: Record<Priority, ApiTask['priority']> = { 0: 'low', 1: 'normal', 2: 'high' }
const PRIORITY_FROM_API: Record<ApiTask['priority'], Priority> = { low: 0, normal: 1, high: 2 }

export function toLocalTask(record: ApiTask): Task {
  return {
    id: record.id,
    remoteId: record.id,
    title: record.title,
    notes: record.notes,
    status: record.status as TaskStatus,
    priority: PRIORITY_FROM_API[record.priority] ?? 1,
    updatedAt: record.updatedAt,
    version: record.version,
    serverVersion: record.version,
    syncState: 'synced',
  }
}

function toApiInput(task: Task) {
  return {
    title: task.title,
    notes: task.notes,
    status: task.status,
    priority: PRIORITY_TO_API[task.priority],
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function createApiRemote(): RemoteApi {
  return {
    async create(task, workspaceId) {
      // The local id doubles as the idempotency key when it is a real uuid, so a
      // create whose response was lost can be retried without duplicating.
      const clientId = UUID_PATTERN.test(task.id) ? task.id : undefined
      const { task: created } = await api.createTask(workspaceId, { ...toApiInput(task), clientId })
      return { remoteId: created.id, serverVersion: created.version }
    },

    async update(remoteId, task, workspaceId) {
      try {
        const { task: updated } = await api.updateTask(workspaceId, remoteId, {
          version: task.serverVersion,
          ...toApiInput(task),
        })
        return { serverVersion: updated.version }
      } catch (error) {
        if (error instanceof ApiClientError && error.code === 'version_conflict') {
          const current = (error.details as { task?: ApiTask } | undefined)?.task
          if (current) throw new ConflictError(toLocalTask(current))
        }
        throw error
      }
    },

    async remove(remoteId, workspaceId) {
      try {
        await api.deleteTask(workspaceId, remoteId)
      } catch (error) {
        // Already gone is the outcome we wanted.
        if (error instanceof ApiClientError && error.status === 404) return
        throw error
      }
    },

    async list(workspaceId) {
      const { tasks } = await api.listTasks(workspaceId)
      return tasks.map(toLocalTask)
    },
  }
}

export const apiRemote = createApiRemote()
