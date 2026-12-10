import type { RemoteRecord, Task } from './types'

export const REMOTE_BASE = 'https://api.restful-api.dev/objects'

export interface RemoteApi {
  create(task: Task, boardId: string): Promise<string>
  update(remoteId: string, task: Task): Promise<void>
  remove(remoteId: string): Promise<void>
  list(boardId: string): Promise<Task[]>
}

interface FetchLike {
  (input: string, init?: RequestInit): Promise<Response>
}

const prefix = (boardId: string) => `${boardId}::`

function toRecord(task: Task, boardId: string) {
  return { name: `${prefix(boardId)}${task.id}`, data: { ...task, boardId } as unknown as Record<string, unknown> }
}

function fromRecord(record: RemoteRecord): Task | null {
  const data = record.data as unknown as Task | undefined
  if (!data || typeof data.id !== 'string' || typeof data.title !== 'string') return null
  return {
    ...data,
    remoteId: record.id,
    syncState: 'synced',
  }
}

/**
 * The demo backend is the public restful-api.dev sandbox: real HTTP verbs, real
 * latency, real failures, no auth. Records are namespaced by a per-browser board
 * id so two visitors never share a board, and the whole adapter sits behind
 * RemoteApi so a real service can replace it without touching the sync engine.
 */
export function createHttpRemote(fetchImpl: FetchLike = fetch, baseUrl = REMOTE_BASE): RemoteApi {
  async function request(path: string, init?: RequestInit) {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    })
    if (!response.ok) {
      throw new Error(`Remote responded ${response.status}`)
    }
    return response
  }

  return {
    async create(task, boardId) {
      const response = await request('', { method: 'POST', body: JSON.stringify(toRecord(task, boardId)) })
      const record = (await response.json()) as RemoteRecord
      return record.id
    },
    async update(remoteId, task) {
      await request(`/${remoteId}`, { method: 'PUT', body: JSON.stringify(toRecord(task, task.remoteId ?? '')) })
    },
    async remove(remoteId) {
      await request(`/${remoteId}`, { method: 'DELETE' })
    },
    async list(boardId) {
      const response = await request('')
      const records = (await response.json()) as RemoteRecord[]
      return records
        .filter((record) => typeof record.name === 'string' && record.name.startsWith(prefix(boardId)))
        .map(fromRecord)
        .filter((task): task is Task => task !== null)
    },
  }
}

export const httpRemote = createHttpRemote()
