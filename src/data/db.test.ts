import { beforeEach, describe, expect, it } from 'vitest'
import { createLocalRepo } from './db'
import type { OutboxEntry, Task } from './types'

const task: Task = {
  id: 'task-1',
  title: 'Check the fence',
  notes: '',
  status: 'backlog',
  priority: 1,
  updatedAt: '2026-12-10T09:00:00.000Z',
  version: 1,
  serverVersion: 1,
  syncState: 'pending',
}

const entry: OutboxEntry = {
  id: 'entry-1',
  taskId: 'task-1',
  op: 'create',
  attempts: 0,
  nextAttemptAt: 0,
  queuedAt: Date.now(),
}

let repo = createLocalRepo('test-db')
let counter = 0

beforeEach(() => {
  counter += 1
  repo = createLocalRepo(`test-db-${counter}`)
})

describe('local repository', () => {
  it('starts empty', async () => {
    expect(await repo.loadTasks()).toEqual([])
    expect(await repo.loadOutbox()).toEqual([])
  })

  it('saves and reloads a task', async () => {
    await repo.saveTask(task)
    expect(await repo.loadTasks()).toEqual([task])
  })

  it('overwrites a task with the same id instead of duplicating it', async () => {
    await repo.saveTask(task)
    await repo.saveTask({ ...task, title: 'Fence checked', version: 2 })
    const tasks = await repo.loadTasks()
    expect(tasks).toHaveLength(1)
    expect(tasks[0].title).toBe('Fence checked')
  })

  it('removes a task', async () => {
    await repo.saveTask(task)
    await repo.removeTask(task.id)
    expect(await repo.loadTasks()).toEqual([])
  })

  it('queues and drains outbox entries', async () => {
    await repo.saveOutboxEntry(entry)
    expect(await repo.loadOutbox()).toEqual([entry])
    await repo.removeOutboxEntry(entry.id)
    expect(await repo.loadOutbox()).toEqual([])
  })

  it('stores meta values', async () => {
    await repo.setMeta('board', 'board-123')
    expect(await repo.getMeta('board')).toBe('board-123')
    expect(await repo.getMeta('missing')).toBeUndefined()
  })

  it('clears everything', async () => {
    await repo.saveTask(task)
    await repo.saveOutboxEntry(entry)
    await repo.clear()
    expect(await repo.loadTasks()).toEqual([])
    expect(await repo.loadOutbox()).toEqual([])
  })
})
