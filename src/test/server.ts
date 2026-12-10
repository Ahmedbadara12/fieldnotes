import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

const API = '/api'

const workspace = { id: 'workspace-1', name: 'Test workspace', role: 'owner', memberCount: 1 }
const user = { id: 'user-1', email: 'test@example.com', displayName: 'Test' }

/**
 * Stand-in for the Fieldnotes API in tests. It keeps just enough state to let
 * the sync engine behave normally: created tasks get an id and version 1, and a
 * PATCH with a stale version answers 409 the way the real server does.
 */
const tasks = new Map<string, { id: string; title: string; notes: string; status: string; priority: string; position: number; version: number; createdBy: string; updatedBy: string; createdAt: string; updatedAt: string }>()

export const handlers = [
  http.get(`${API}/me`, () => HttpResponse.json({ user, workspaces: [workspace] })),

  http.post(`${API}/auth/login`, () => HttpResponse.json({ user })),

  http.post(`${API}/auth/register`, () => HttpResponse.json({ user }, { status: 201 })),

  http.post(`${API}/auth/logout`, () => HttpResponse.json({ ok: true })),

  http.get(`${API}/workspaces/:workspaceId/tasks`, () => HttpResponse.json({ tasks: [...tasks.values()] })),

  http.post(`${API}/workspaces/:workspaceId/tasks`, async ({ request }) => {
    const body = (await request.json()) as { title: string; notes?: string; status?: string; priority?: string }
    const now = new Date().toISOString()
    const task = {
      id: `server-${tasks.size + 1}`,
      title: body.title,
      notes: body.notes ?? '',
      status: body.status ?? 'backlog',
      priority: body.priority ?? 'normal',
      position: tasks.size,
      version: 1,
      createdBy: user.id,
      updatedBy: user.id,
      createdAt: now,
      updatedAt: now,
    }
    tasks.set(task.id, task)
    return HttpResponse.json({ task }, { status: 201 })
  }),

  http.patch(`${API}/workspaces/:workspaceId/tasks/:taskId`, async ({ params, request }) => {
    const existing = tasks.get(String(params.taskId))
    if (!existing) return HttpResponse.json({ error: { code: 'task_not_found', message: 'Task not found' } }, { status: 404 })
    const body = (await request.json()) as { version?: number; title?: string; notes?: string; status?: string; priority?: string }
    if (body.version !== existing.version) {
      return HttpResponse.json(
        { error: { code: 'version_conflict', message: 'Someone else changed this task first', details: { task: existing } } },
        { status: 409 },
      )
    }
    const updated = {
      ...existing,
      title: body.title ?? existing.title,
      notes: body.notes ?? existing.notes,
      status: body.status ?? existing.status,
      priority: body.priority ?? existing.priority,
      version: existing.version + 1,
      updatedAt: new Date().toISOString(),
    }
    tasks.set(updated.id, updated)
    return HttpResponse.json({ task: updated })
  }),

  http.delete(`${API}/workspaces/:workspaceId/tasks/:taskId`, ({ params }) => {
    tasks.delete(String(params.taskId))
    return HttpResponse.json({ ok: true })
  }),

  http.get(`${API}/workspaces/:workspaceId/tasks/:taskId/comments`, () => HttpResponse.json({ comments: [] })),

  http.post(`${API}/workspaces/:workspaceId/tasks/:taskId/comments`, async ({ request }) => {
    const body = (await request.json()) as { body: string }
    return HttpResponse.json(
      {
        comment: {
          id: `comment-${Date.now()}`,
          body: body.body,
          authorId: user.id,
          authorName: user.displayName,
          createdAt: new Date().toISOString(),
        },
      },
      { status: 201 },
    )
  }),

  http.get(`${API}/workspaces/:workspaceId/events`, () => HttpResponse.json({ events: [], cursor: 0 })),

  http.post(`${API}/workspaces/:workspaceId/presence`, () =>
    HttpResponse.json({ present: [{ userId: user.id, displayName: user.displayName, lastSeen: new Date().toISOString() }] }),
  ),

  http.get(`${API}/workspaces/:workspaceId/members`, () =>
    HttpResponse.json({ members: [{ userId: user.id, email: user.email, displayName: user.displayName, role: 'owner' }] }),
  ),
]

export const server = setupServer(...handlers)
