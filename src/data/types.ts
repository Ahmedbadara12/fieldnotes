export type TaskStatus = 'backlog' | 'today' | 'done'

/** 0 = low, 1 = normal, 2 = high. */
export type Priority = 0 | 1 | 2

export type SyncState = 'synced' | 'pending' | 'conflict' | 'error'

export interface Task {
  /** Local id, generated on the device. Never changes. */
  id: string
  /** Id of the record in the remote store, once the first push succeeded. */
  remoteId?: string
  title: string
  notes: string
  status: TaskStatus
  priority: Priority
  /** ISO timestamp of the last local change. Used for last-write-wins merges. */
  updatedAt: string
  /** Increments on every local change, so the UI can show what changed. */
  version: number
  /**
   * The version the server last confirmed. Sent back on the next push so a
   * concurrent edit is rejected with 409 instead of silently overwritten.
   */
  serverVersion: number
  syncState: SyncState
}

export type OutboxOp = 'create' | 'update' | 'delete'

export interface OutboxEntry {
  id: string
  taskId: string
  op: OutboxOp
  attempts: number
  /** Epoch ms; the entry is not retried before this. */
  nextAttemptAt: number
  queuedAt: number
}

export interface RemoteRecord {
  id: string
  name: string
  data: Record<string, unknown>
}

export const MAX_ATTEMPTS = 5

export const STATUS_LABELS: Record<TaskStatus, string> = {
  backlog: 'Backlog',
  today: 'Today',
  done: 'Done',
}

export const PRIORITY_LABELS: Record<Priority, string> = {
  0: 'Low',
  1: 'Normal',
  2: 'High',
}
