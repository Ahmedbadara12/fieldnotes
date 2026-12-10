/**
 * Thin client for the Fieldnotes API.
 *
 * Every call sends the session cookie, parses the JSON error envelope the
 * server returns ({ error: { code, message, details } }) and rethrows it as an
 * ApiClientError so callers can branch on `code` (for example version_conflict)
 * instead of parsing strings.
 */

export interface ApiErrorBody {
  code: string
  message: string
  details?: unknown
}

export class ApiClientError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: unknown

  constructor(status: number, body: ApiErrorBody) {
    super(body.message)
    this.name = 'ApiClientError'
    this.status = status
    this.code = body.code
    this.details = body.details
  }
}

export interface ApiUser {
  id: string
  email: string
  displayName: string
}

export interface ApiWorkspace {
  id: string
  name: string
  role: 'owner' | 'member'
  memberCount: number
}

export interface ApiTask {
  id: string
  title: string
  notes: string
  status: 'backlog' | 'today' | 'done'
  priority: 'low' | 'normal' | 'high'
  position: number
  version: number
  createdBy: string
  updatedBy: string
  createdAt: string
  updatedAt: string
}

export interface ApiComment {
  id: string
  body: string
  authorId: string
  authorName: string
  createdAt: string
}

export interface ApiEvent {
  id: number
  taskId: string | null
  kind: 'created' | 'updated' | 'moved' | 'deleted' | 'commented'
  payload: Record<string, unknown>
  actorId: string
  actorName: string
  createdAt: string
}

export interface ApiMember {
  userId: string
  email: string
  displayName: string
  role: 'owner' | 'member'
}

const BASE = '/api'

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  })

  if (response.status === 204) return undefined as T

  const text = await response.text()
  const parsed: unknown = text ? JSON.parse(text) : null

  if (!response.ok) {
    const body = (parsed as { error?: ApiErrorBody } | null)?.error
    throw new ApiClientError(response.status, body ?? { code: 'unknown', message: `Request failed (${response.status})` })
  }

  return parsed as T
}

export const api = {
  me: () => request<{ user: ApiUser; workspaces: ApiWorkspace[] }>('/me'),

  register: (input: { email: string; password: string; displayName?: string }) =>
    request<{ user: ApiUser }>('/auth/register', { method: 'POST', body: JSON.stringify(input) }),

  login: (input: { email: string; password: string }) =>
    request<{ user: ApiUser }>('/auth/login', { method: 'POST', body: JSON.stringify(input) }),

  logout: () => request<{ ok: true }>('/auth/logout', { method: 'POST' }),

  listTasks: (workspaceId: string) =>
    request<{ tasks: ApiTask[] }>(`/workspaces/${workspaceId}/tasks`),

  createTask: (
    workspaceId: string,
    input: { title: string; notes?: string; status?: string; priority?: string; clientId?: string },
  ) =>
    request<{ task: ApiTask }>(`/workspaces/${workspaceId}/tasks`, { method: 'POST', body: JSON.stringify(input) }),

  updateTask: (
    workspaceId: string,
    taskId: string,
    input: { version: number; title?: string; notes?: string; status?: string; priority?: string; position?: number },
  ) =>
    request<{ task: ApiTask }>(`/workspaces/${workspaceId}/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  deleteTask: (workspaceId: string, taskId: string) =>
    request<{ ok: true }>(`/workspaces/${workspaceId}/tasks/${taskId}`, { method: 'DELETE' }),

  listComments: (workspaceId: string, taskId: string) =>
    request<{ comments: ApiComment[] }>(`/workspaces/${workspaceId}/tasks/${taskId}/comments`),

  addComment: (workspaceId: string, taskId: string, body: string) =>
    request<{ comment: ApiComment }>(`/workspaces/${workspaceId}/tasks/${taskId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  listEvents: (workspaceId: string, since = 0, waitSeconds = 0) =>
    request<{ events: ApiEvent[]; cursor: number }>(
      `/workspaces/${workspaceId}/events?since=${since}&wait=${waitSeconds}`,
    ),

  /** Heartbeat that also returns who else has the board open right now. */
  beaconPresence: (workspaceId: string) =>
    request<{ present: { userId: string; displayName: string; lastSeen: string }[] }>(
      `/workspaces/${workspaceId}/presence`,
      { method: 'POST' },
    ),

  listMembers: (workspaceId: string) =>
    request<{ members: ApiMember[] }>(`/workspaces/${workspaceId}/members`),

  inviteMember: (workspaceId: string, email: string) =>
    request<{ member: ApiMember }>(`/workspaces/${workspaceId}/members`, {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  createWorkspace: (name: string) =>
    request<{ workspace: ApiWorkspace }>('/workspaces', { method: 'POST', body: JSON.stringify({ name }) }),
}
