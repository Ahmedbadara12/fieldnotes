import { describe, expect, it, vi } from 'vitest'
import { backoffDelay, isDue, mergeRemote, processOutbox, sortQueue } from './syncEngine'
import type { OutboxEntry, Task } from './types'
import type { LocalRepo } from './db'
import type { RemoteApi } from './remote'

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    title: 'Check the fence',
    notes: '',
    status: 'backlog',
    priority: 1,
    updatedAt: '2026-12-10T09:00:00.000Z',
    version: 1,
    serverVersion: 1,
    syncState: 'pending',
    ...overrides,
  }
}

function makeEntry(overrides: Partial<OutboxEntry> = {}): OutboxEntry {
  return {
    id: 'entry-1',
    taskId: 'task-1',
    op: 'create',
    attempts: 0,
    nextAttemptAt: 0,
    queuedAt: 1,
    ...overrides,
  }
}

function makeRepo() {
  const saved: Task[] = []
  const removed: string[] = []
  const removedEntries: string[] = []
  const savedEntries: OutboxEntry[] = []
  const repo = {
    saveTask: vi.fn(async (task: Task) => {
      saved.push(task)
    }),
    removeTask: vi.fn(async (id: string) => {
      removed.push(id)
    }),
    saveOutboxEntry: vi.fn(async (entry: OutboxEntry) => {
      savedEntries.push(entry)
    }),
    removeOutboxEntry: vi.fn(async (id: string) => {
      removedEntries.push(id)
    }),
  } satisfies Partial<LocalRepo>
  return { repo, saved, removed, removedEntries, savedEntries }
}

function makeRemote(overrides: Partial<RemoteApi> = {}) {
  const remote: RemoteApi = {
    create: vi.fn(async () => ({ remoteId: 'remote-1', serverVersion: 2 })),
    update: vi.fn(async () => ({ serverVersion: 2 })),
    remove: vi.fn(async () => {}),
    list: vi.fn(async () => []),
    ...overrides,
  }
  return remote
}

describe('backoffDelay', () => {
  it('doubles each attempt and stops at the cap', () => {
    expect(backoffDelay(1)).toBe(500)
    expect(backoffDelay(2)).toBe(1000)
    expect(backoffDelay(3)).toBe(2000)
    expect(backoffDelay(20)).toBe(30_000)
  })
})

describe('queue helpers', () => {
  it('treats entries as due only after their next attempt time', () => {
    expect(isDue(makeEntry({ nextAttemptAt: 100 }), 50)).toBe(false)
    expect(isDue(makeEntry({ nextAttemptAt: 100 }), 100)).toBe(true)
  })

  it('orders by queue time', () => {
    const ordered = sortQueue([makeEntry({ id: 'b', queuedAt: 2 }), makeEntry({ id: 'a', queuedAt: 1 })])
    expect(ordered.map((entry) => entry.id)).toEqual(['a', 'b'])
  })
})

describe('processOutbox', () => {
  it('creates a remote record and stores its id', async () => {
    const { repo, saved, removedEntries } = makeRepo()
    const remote = makeRemote()
    const result = await processOutbox([makeEntry()], { 'task-1': makeTask() }, {
      repo,
      remote,
      workspaceId: 'workspace-1',
      now: 10,
    })

    expect(remote.create).toHaveBeenCalledTimes(1)
    expect(result.synced[0]).toMatchObject({ id: 'task-1', remoteId: 'remote-1', syncState: 'synced' })
    expect(saved[0].remoteId).toBe('remote-1')
    expect(removedEntries).toEqual(['entry-1'])
  })

  it('updates instead of creating when the task already has a remote id', async () => {
    const { repo } = makeRepo()
    const remote = makeRemote()
    await processOutbox([makeEntry({ op: 'update' })], { 'task-1': makeTask({ remoteId: 'remote-9' }) }, {
      repo,
      remote,
      workspaceId: 'workspace-1',
      now: 10,
    })
    expect(remote.update).toHaveBeenCalledWith('remote-9', expect.objectContaining({ id: 'task-1' }), 'workspace-1')
    expect(remote.create).not.toHaveBeenCalled()
  })

  it('deletes locally and remotely', async () => {
    const { repo, removed } = makeRepo()
    const remote = makeRemote()
    const result = await processOutbox([makeEntry({ op: 'delete' })], { 'task-1': makeTask({ remoteId: 'remote-9' }) }, {
      repo,
      remote,
      workspaceId: 'workspace-1',
      now: 10,
    })
    expect(remote.remove).toHaveBeenCalledWith('remote-9', 'workspace-1')
    expect(removed).toEqual(['task-1'])
    expect(result.removed).toEqual(['task-1'])
  })

  it('schedules a retry with backoff when the network fails', async () => {
    const { repo, savedEntries } = makeRepo()
    const remote = makeRemote({ create: vi.fn(async () => { throw new Error('offline') }) })
    const result = await processOutbox([makeEntry()], { 'task-1': makeTask() }, {
      repo,
      remote,
      workspaceId: 'workspace-1',
      now: 1000,
    })
    expect(result.retried[0]).toMatchObject({ attempts: 1, nextAttemptAt: 1500 })
    expect(savedEntries[0].attempts).toBe(1)
  })

  it('gives up after the attempt ceiling and flags the task', async () => {
    const { repo, saved } = makeRepo()
    const remote = makeRemote({ create: vi.fn(async () => { throw new Error('offline') }) })
    const result = await processOutbox([makeEntry({ attempts: 4 })], { 'task-1': makeTask() }, {
      repo,
      remote,
      workspaceId: 'workspace-1',
      now: 1000,
    })
    expect(result.abandoned).toHaveLength(1)
    expect(saved.at(-1)?.syncState).toBe('error')
  })

  it('skips entries that are not due yet', async () => {
    const { repo } = makeRepo()
    const remote = makeRemote()
    const result = await processOutbox([makeEntry({ nextAttemptAt: 5000 })], { 'task-1': makeTask() }, {
      repo,
      remote,
      workspaceId: 'workspace-1',
      now: 1000,
    })
    expect(remote.create).not.toHaveBeenCalled()
    expect(result.synced).toHaveLength(0)
  })
})

describe('mergeRemote', () => {
  const local = makeTask({ updatedAt: '2026-12-10T09:00:00.000Z', serverVersion: 1 })
  const newerRemote = makeTask({ title: 'From the server', updatedAt: '2026-12-10T10:00:00.000Z', version: 2, serverVersion: 2 })
  const olderRemote = makeTask({ title: 'Stale server copy', updatedAt: '2026-12-09T10:00:00.000Z', version: 1, serverVersion: 1 })

  it('adopts a newer server copy when nothing is pending locally', () => {
    const result = mergeRemote([local], [newerRemote], new Set())
    expect(result.adopted).toHaveLength(1)
    expect(result.conflicts).toHaveLength(0)
  })

  it('flags a conflict when local edits are still queued', () => {
    const result = mergeRemote([local], [newerRemote], new Set([local.id]))
    expect(result.conflicts[0]).toMatchObject({ local: { id: local.id } })
  })

  it('ignores an older server copy', () => {
    const result = mergeRemote([local], [olderRemote], new Set())
    expect(result.adopted).toHaveLength(0)
    expect(result.conflicts).toHaveLength(0)
  })

  it('reports a task the server no longer has, so a delete propagates', () => {
    const synced = makeTask({ id: 'task-2', remoteId: 'remote-2', syncState: 'synced' })
    const result = mergeRemote([synced], [], new Set())
    expect(result.removed.map((task) => task.id)).toEqual(['task-2'])
  })

  it('keeps a task that has an edit queued, even if the server does not list it', () => {
    const synced = makeTask({ id: 'task-2', remoteId: 'remote-2', syncState: 'synced' })
    const result = mergeRemote([synced], [], new Set(['task-2']))
    expect(result.removed).toHaveLength(0)
  })

  it('never reports a task that has not reached the server yet', () => {
    const localOnly = makeTask({ id: 'task-3', syncState: 'pending' })
    const result = mergeRemote([localOnly], [], new Set())
    expect(result.removed).toHaveLength(0)
  })

  it('adopts tasks this device has never seen', () => {
    const result = mergeRemote([], [newerRemote], new Set())
    expect(result.adopted[0].id).toBe(newerRemote.id)
  })
})
