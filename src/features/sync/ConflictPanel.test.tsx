import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import ConflictPanel from './ConflictPanel'
import { renderWithProviders } from '../../test/utils'
import type { Task } from '../../data/types'

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    remoteId: 'server-1',
    title: 'Check the fence',
    notes: 'North side',
    status: 'backlog',
    priority: 1,
    updatedAt: '2026-12-10T09:00:00.000Z',
    version: 2,
    serverVersion: 1,
    syncState: 'conflict',
    ...overrides,
  }
}

const local = makeTask()
const remote = makeTask({
  id: 'server-1',
  title: 'Someone else’s title',
  notes: 'Changed on the other laptop',
  status: 'today',
  version: 4,
  serverVersion: 4,
  syncState: 'synced',
  updatedAt: '2026-12-10T11:00:00.000Z',
})

function renderPanel() {
  return renderWithProviders(<ConflictPanel />, {
    preloaded: { tasks: { items: { 'task-1': local }, conflicts: { 'task-1': remote }, hydrated: true } },
  })
}

describe('ConflictPanel', () => {
  it('shows both versions so the choice is informed', () => {
    renderPanel()
    expect(screen.getByText('Your version')).toBeInTheDocument()
    expect(screen.getByText('Server version')).toBeInTheDocument()
    expect(screen.getAllByText('Check the fence').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Someone else’s title').length).toBeGreaterThan(0)
  })

  it('takes the server version and clears the conflict', async () => {
    const user = userEvent.setup()
    const { store } = renderPanel()
    await user.click(screen.getByRole('button', { name: 'Take the server version' }))
    expect(store.getState().tasks.items['task-1'].title).toBe('Someone else’s title')
    expect(store.getState().tasks.conflicts['task-1']).toBeUndefined()
  })

  it('keeps the local version and queues it with the server version it lost to', async () => {
    const user = userEvent.setup()
    const { store } = renderPanel()
    await user.click(screen.getByRole('button', { name: 'Keep my version' }))
    const task = store.getState().tasks.items['task-1']
    expect(task.title).toBe('Check the fence')
    expect(task.serverVersion).toBe(4)
    expect(task.syncState).toBe('pending')
    expect(store.getState().tasks.outbox).toHaveLength(1)
  })
})
