import { describe, expect, it } from 'vitest'
import reducer, {
  conflictResolved,
  conflictsDetected,
  filtersChanged,
  hydrated,
  taskMoved,
  taskRemoved,
  taskSaved,
  taskSynced,
  initialTasksState,
} from './tasksSlice'
import type { Task } from '../../data/types'

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    title: 'Check the fence',
    notes: '',
    status: 'backlog',
    priority: 1,
    updatedAt: '2026-12-10T09:00:00.000Z',
    version: 0,
    serverVersion: 1,
    syncState: 'pending',
    ...overrides,
  }
}

describe('tasksSlice', () => {
  it('hydrates tasks and the outbox', () => {
    const state = reducer(
      initialTasksState,
      hydrated({ tasks: [makeTask()], outbox: [] }),
    )
    expect(state.hydrated).toBe(true)
    expect(state.items['task-1']).toBeDefined()
  })

  it('marks a saved task pending and queues a create', () => {
    const state = reducer(initialTasksState, taskSaved(makeTask()))
    expect(state.items['task-1'].version).toBe(1)
    expect(state.items['task-1'].syncState).toBe('pending')
    expect(state.outbox).toHaveLength(1)
    expect(state.outbox[0].op).toBe('create')
  })

  it('collapses repeated edits into one queued entry', () => {
    let state = reducer(initialTasksState, taskSaved(makeTask()))
    state = reducer(state, taskSaved(makeTask({ title: 'Second pass' })))
    state = reducer(state, taskSaved(makeTask({ title: 'Third pass' })))
    expect(state.outbox).toHaveLength(1)
    expect(state.outbox[0].op).toBe('create')
    expect(state.items['task-1'].title).toBe('Third pass')
  })

  it('queues an update once a remote id exists', () => {
    let state = reducer(initialTasksState, taskSaved(makeTask({ remoteId: 'remote-1' })))
    expect(state.outbox[0].op).toBe('update')
    state = reducer(state, taskSynced({ id: 'task-1', remoteId: 'remote-1' }))
    expect(state.items['task-1'].syncState).toBe('synced')
  })

  it('moves a task and bumps its version', () => {
    const start = reducer(initialTasksState, taskSaved(makeTask()))
    const state = reducer(start, taskMoved({ id: 'task-1', status: 'today' }))
    expect(state.items['task-1'].status).toBe('today')
    expect(state.items['task-1'].version).toBe(2)
  })

  it('queues a delete for synced tasks and drops queued work', () => {
    let state = reducer(initialTasksState, taskSaved(makeTask({ remoteId: 'remote-1' })))
    state = reducer(state, taskRemoved('task-1'))
    expect(state.items['task-1']).toBeUndefined()
    expect(state.outbox).toHaveLength(1)
    expect(state.outbox[0].op).toBe('delete')
  })

  it('does not queue a remote delete for a task that never synced', () => {
    let state = reducer(initialTasksState, taskSaved(makeTask()))
    state = reducer(state, taskRemoved('task-1'))
    expect(state.outbox).toHaveLength(0)
  })

  it('records a conflict and resolves it in favour of the server', () => {
    const start = reducer(initialTasksState, taskSaved(makeTask({ remoteId: 'remote-1' })))
    const remote = makeTask({ title: 'Server title', remoteId: 'remote-1', syncState: 'synced' })
    let state = reducer(start, conflictsDetected([{ localId: 'task-1', remote }]))
    expect(state.items['task-1'].syncState).toBe('conflict')
    state = reducer(state, conflictResolved({ id: 'task-1', resolution: 'remote' }))
    expect(state.items['task-1'].title).toBe('Server title')
    expect(state.conflicts['task-1']).toBeUndefined()
  })

  it('resolves a conflict in favour of this device by re-queueing', () => {
    const start = reducer(initialTasksState, taskSaved(makeTask({ remoteId: 'remote-1' })))
    let state = reducer(
      start,
      conflictsDetected([{ localId: 'task-1', remote: makeTask({ title: 'Server title', remoteId: 'remote-1', version: 4 }) }]),
    )
    state = reducer(state, conflictResolved({ id: 'task-1', resolution: 'local' }))
    expect(state.items['task-1'].title).toBe('Check the fence')
    expect(state.items['task-1'].syncState).toBe('pending')
    expect(state.items['task-1'].serverVersion).toBe(4)
    expect(state.outbox).toHaveLength(1)
  })

  it('stores filters', () => {
    const state = reducer(initialTasksState, filtersChanged({ query: 'fence', priority: 2 }))
    expect(state.query).toBe('fence')
    expect(state.priority).toBe(2)
  })
})
