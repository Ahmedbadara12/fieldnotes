import { MAX_ATTEMPTS, type OutboxEntry, type Task } from './types'
import type { LocalRepo } from './db'
import type { RemoteApi } from './remote'

const BASE_DELAY_MS = 500
const MAX_DELAY_MS = 30_000

/** Exponential backoff with a cap, so a dead network does not hammer the API. */
export function backoffDelay(attempts: number, baseMs = BASE_DELAY_MS, capMs = MAX_DELAY_MS): number {
  const exponential = baseMs * 2 ** Math.max(0, attempts - 1)
  return Math.min(exponential, capMs)
}

export function isDue(entry: OutboxEntry, now: number): boolean {
  return entry.nextAttemptAt <= now
}

export function sortQueue(entries: OutboxEntry[]): OutboxEntry[] {
  return [...entries].sort((a, b) => a.queuedAt - b.queuedAt)
}

export interface SyncContext {
  repo: Pick<LocalRepo, 'saveTask' | 'removeTask' | 'saveOutboxEntry' | 'removeOutboxEntry'>
  remote: RemoteApi
  boardId: string
  now?: number
}

export interface SyncResult {
  synced: Task[]
  retried: OutboxEntry[]
  abandoned: OutboxEntry[]
  removed: string[]
}

/**
 * Push every due entry to the remote, oldest first.
 *
 * - create falls back to update when the record already exists remotely, and
 *   update falls back to create when it does not, so a lost response cannot
 *   leave a task stranded.
 * - a failure increments attempts and pushes the next try into the future.
 * - after MAX_ATTEMPTS the entry is dropped and the task is marked "error",
 *   which surfaces in the UI instead of retrying forever.
 */
export async function processOutbox(
  entries: OutboxEntry[],
  tasks: Record<string, Task>,
  ctx: SyncContext,
): Promise<SyncResult> {
  const now = ctx.now ?? Date.now()
  const result: SyncResult = { synced: [], retried: [], abandoned: [], removed: [] }

  for (const entry of sortQueue(entries.filter((item) => isDue(item, now)))) {
    const task = tasks[entry.taskId]
    if (!task) {
      await ctx.repo.removeOutboxEntry(entry.id)
      result.removed.push(entry.taskId)
      continue
    }

    try {
      if (entry.op === 'delete') {
        if (task.remoteId) await ctx.remote.remove(task.remoteId)
        await ctx.repo.removeTask(task.id)
        await ctx.repo.removeOutboxEntry(entry.id)
        result.removed.push(task.id)
        continue
      }

      const needsCreate = entry.op === 'create' || !task.remoteId
      if (needsCreate) {
        const remoteId = await ctx.remote.create(task, ctx.boardId)
        const synced: Task = { ...task, remoteId, syncState: 'synced' }
        await ctx.repo.saveTask(synced)
        result.synced.push(synced)
      } else {
        await ctx.remote.update(task.remoteId!, task)
        const synced: Task = { ...task, syncState: 'synced' }
        await ctx.repo.saveTask(synced)
        result.synced.push(synced)
      }
      await ctx.repo.removeOutboxEntry(entry.id)
    } catch {
      const attempts = entry.attempts + 1
      if (attempts >= MAX_ATTEMPTS) {
        const failed: Task = { ...task, syncState: 'error' }
        await ctx.repo.saveTask(failed)
        await ctx.repo.removeOutboxEntry(entry.id)
        result.abandoned.push({ ...entry, attempts })
        continue
      }
      const retried: OutboxEntry = { ...entry, attempts, nextAttemptAt: now + backoffDelay(attempts) }
      await ctx.repo.saveOutboxEntry(retried)
      result.retried.push(retried)
    }
  }

  return result
}

export interface Conflict {
  local: Task
  remote: Task
}

export interface MergeResult {
  adopted: Task[]
  conflicts: Conflict[]
}

/**
 * Reconcile what the server has with what this device has.
 * - nothing pending locally: the server wins, the local copy is refreshed.
 * - a pending local change and a newer server copy: that is a real conflict, and
 *   the user picks a side (the UI shows both versions).
 * - a pending local change and an older server copy: keep the local edit, the
 *   outbox will push it.
 */
export function mergeRemote(
  localTasks: Task[],
  remoteTasks: Task[],
  pendingTaskIds: Set<string>,
): MergeResult {
  const result: MergeResult = { adopted: [], conflicts: [] }
  const localById = new Map(localTasks.map((task) => [task.id, task]))

  for (const remote of remoteTasks) {
    const local = localById.get(remote.id)
    if (!local) {
      result.adopted.push(remote)
      continue
    }
    const remoteIsNewer = remote.updatedAt > local.updatedAt
    if (!remoteIsNewer) continue

    if (pendingTaskIds.has(local.id)) {
      result.conflicts.push({ local, remote })
    } else {
      result.adopted.push(remote)
    }
  }

  return result
}
