import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import BoardPage from './BoardPage'
import { renderWithProviders } from '../test/utils'
import type { Task } from '../data/types'

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    title: 'Check the fence',
    notes: 'North side',
    status: 'backlog',
    priority: 1,
    updatedAt: '2026-12-10T09:00:00.000Z',
    version: 1,
    serverVersion: 1,
    syncState: 'synced',
    remoteId: 'remote-1',
    ...overrides,
  }
}

const tasks: Record<string, Task> = {
  'task-1': makeTask(),
  'task-2': makeTask({ id: 'task-2', title: 'Order seed', status: 'today', priority: 2 }),
  'task-3': makeTask({ id: 'task-3', title: 'Fix the gate', status: 'done', priority: 0 }),
}

function renderBoard(preloaded = { tasks: { items: tasks, hydrated: true } }) {
  return renderWithProviders(<BoardPage />, { preloaded })
}

describe('BoardPage', () => {
  it('renders the three columns with their tasks', () => {
    renderBoard()
    const backlog = screen.getByRole('region', { name: 'Backlog' })
    expect(within(backlog).getByText('Check the fence')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Today' })).getByText('Order seed')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Done' })).getByText('Fix the gate')).toBeInTheDocument()
  })

  it('reports the task count', () => {
    renderBoard()
    expect(screen.getByText(/3 tasks · 1 done · 1 member · you are owner/)).toBeInTheDocument()
  })

  it('announces a move for screen reader users', async () => {
    const user = userEvent.setup()
    renderBoard()
    await user.click(screen.getByRole('button', { name: 'Move Check the fence to Today' }))
    await waitFor(() =>
      expect(screen.getByText('Check the fence moved to Today')).toBeInTheDocument(),
    )
  })

  it('filters by search text', async () => {
    const user = userEvent.setup()
    renderBoard()
    await user.type(screen.getByLabelText('Search tasks'), 'gate')
    expect(screen.queryByText('Check the fence')).not.toBeInTheDocument()
    expect(screen.getByText('Fix the gate')).toBeInTheDocument()
  })

  it('filters by priority', async () => {
    const user = userEvent.setup()
    renderBoard()
    await user.selectOptions(screen.getByLabelText('Filter by priority'), '2')
    expect(screen.getByText('Order seed')).toBeInTheDocument()
    expect(screen.queryByText('Check the fence')).not.toBeInTheDocument()
  })

  it('moves a task to the next column with the arrow button', async () => {
    const user = userEvent.setup()
    const { store } = renderBoard()
    await user.click(screen.getByRole('button', { name: 'Move Check the fence to Today' }))
    await waitFor(() => expect(store.getState().tasks.items['task-1'].status).toBe('today'))
  })

  it('adds a task through the form', async () => {
    const user = userEvent.setup()
    const { store } = renderBoard()
    await user.click(screen.getByRole('button', { name: 'New task' }))
    await user.type(screen.getByLabelText('Title'), 'Sharpen the scythe')
    await user.click(screen.getByRole('button', { name: 'Add task' }))

    await waitFor(() => expect(screen.getByText('Sharpen the scythe')).toBeInTheDocument())
    // Assert the durable outcome, not a transient queue. The push runs against
    // the test server, so the outbox entry can already be drained by the time
    // this line runs; asserting it here failed intermittently in CI. The queue
    // itself is covered directly in syncEngine.test.ts and tasksSlice.test.ts.
    await waitFor(() => expect(Object.values(store.getState().tasks.items)).toHaveLength(4))
    const added = Object.values(store.getState().tasks.items).find(
      (task) => task.title === 'Sharpen the scythe',
    )
    expect(added).toMatchObject({ status: 'backlog', version: 1 })
  })
})
