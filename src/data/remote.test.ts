import { describe, expect, it } from 'vitest'
import { http, HttpResponse } from 'msw'
import { server } from '../test/server'
import { ConflictError, apiRemote, toLocalTask } from './remote'
import type { Task } from './types'

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'local-1',
    remoteId: 'server-1',
    title: 'Check the fence',
    notes: '',
    status: 'backlog',
    priority: 1,
    updatedAt: '2026-12-10T09:00:00.000Z',
    version: 2,
    serverVersion: 1,
    syncState: 'pending',
    ...overrides,
  }
}

describe('apiRemote', () => {
  it('sends the local id as the idempotency key when it is a uuid', async () => {
    let sent: { clientId?: string; title?: string } = {}
    server.use(
      http.post('/api/workspaces/:workspaceId/tasks', async ({ request }) => {
        sent = (await request.json()) as { clientId?: string; title?: string }
        return HttpResponse.json({
          task: {
            id: 'server-9',
            title: sent.title,
            notes: '',
            status: 'backlog',
            priority: 'normal',
            position: 0,
            version: 1,
            createdBy: 'user-1',
            updatedBy: 'user-1',
            createdAt: '2026-12-10T09:00:00.000Z',
            updatedAt: '2026-12-10T09:00:00.000Z',
          },
        }, { status: 201 })
      }),
    )

    const uuid = '3f1d8f9a-1c2b-4d3e-9f10-abcdef123456'
    await apiRemote.create(makeTask({ id: uuid, remoteId: undefined }), 'workspace-1')
    expect(sent.clientId).toBe(uuid)

    await apiRemote.create(makeTask({ id: 'id-not-a-uuid', remoteId: undefined }), 'workspace-1')
    expect(sent.clientId).toBeUndefined()
  })

  it('sends the server version it last saw, so a stale edit is refused', async () => {
    let sentVersion: number | undefined
    server.use(
      http.patch('/api/workspaces/:workspaceId/tasks/:taskId', async ({ request }) => {
        const body = (await request.json()) as { version: number }
        sentVersion = body.version
        return HttpResponse.json({
          error: {
            code: 'version_conflict',
            message: 'Someone else changed this task first',
            details: {
              task: {
                id: 'server-1',
                title: 'Someone else’s title',
                notes: '',
                status: 'today',
                priority: 'high',
                position: 0,
                version: 4,
                createdBy: 'user-1',
                updatedBy: 'user-2',
                createdAt: '2026-12-10T08:00:00.000Z',
                updatedAt: '2026-12-10T11:00:00.000Z',
              },
            },
          },
        }, { status: 409 })
      }),
    )

    const task = makeTask({ serverVersion: 1 })
    await expect(apiRemote.update('server-1', task, 'workspace-1')).rejects.toBeInstanceOf(ConflictError)
    expect(sentVersion).toBe(1)

    const error = await apiRemote.update('server-1', task, 'workspace-1').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ConflictError)
    expect((error as ConflictError).remote).toMatchObject({
      id: 'server-1',
      title: 'Someone else’s title',
      status: 'today',
      version: 4,
      priority: 2,
    })
  })

  it('turns a server task into a synced local task', () => {
    const local = toLocalTask({
      id: 'server-9',
      title: 'Order seed',
      notes: 'from the co-op',
      status: 'today',
      priority: 'low',
      position: 3,
      version: 5,
      createdBy: 'user-1',
      updatedBy: 'user-2',
      createdAt: '2026-12-10T08:00:00.000Z',
      updatedAt: '2026-12-10T11:00:00.000Z',
    })
    expect(local).toMatchObject({
      id: 'server-9',
      remoteId: 'server-9',
      status: 'today',
      priority: 0,
      version: 5,
      serverVersion: 5,
      syncState: 'synced',
    })
  })

  it('treats a task that is already deleted on the server as removed', async () => {
    server.use(
      http.delete('/api/workspaces/:workspaceId/tasks/:taskId', () =>
        HttpResponse.json({ error: { code: 'task_not_found', message: 'Task not found' } }, { status: 404 }),
      ),
    )
    await expect(apiRemote.remove('server-1', 'workspace-1')).resolves.toBeUndefined()
  })
})
