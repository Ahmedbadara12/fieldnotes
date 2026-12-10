import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { OutboxEntry, Task } from './types'

interface FieldnotesSchema extends DBSchema {
  tasks: { key: string; value: Task }
  outbox: { key: string; value: OutboxEntry }
  meta: { key: string; value: string }
}

export interface LocalRepo {
  loadTasks(): Promise<Task[]>
  saveTask(task: Task): Promise<void>
  removeTask(id: string): Promise<void>
  loadOutbox(): Promise<OutboxEntry[]>
  saveOutboxEntry(entry: OutboxEntry): Promise<void>
  removeOutboxEntry(id: string): Promise<void>
  getMeta(key: string): Promise<string | undefined>
  setMeta(key: string, value: string): Promise<void>
  clear(): Promise<void>
}

/**
 * IndexedDB is the source of truth on the device. The network is an optional
 * side-channel: every write lands here first, and the outbox is what eventually
 * pushes it to the server.
 */
export function createLocalRepo(dbName = 'fieldnotes'): LocalRepo {
  let dbPromise: Promise<IDBPDatabase<FieldnotesSchema>> | null = null

  function db() {
    if (!dbPromise) {
      dbPromise = openDB<FieldnotesSchema>(dbName, 1, {
        upgrade(database) {
          database.createObjectStore('tasks', { keyPath: 'id' })
          database.createObjectStore('outbox', { keyPath: 'id' })
          database.createObjectStore('meta')
        },
      })
    }
    return dbPromise
  }

  return {
    async loadTasks() {
      return (await db()).getAll('tasks')
    },
    async saveTask(task) {
      await (await db()).put('tasks', task)
    },
    async removeTask(id) {
      await (await db()).delete('tasks', id)
    },
    async loadOutbox() {
      return (await db()).getAll('outbox')
    },
    async saveOutboxEntry(entry) {
      await (await db()).put('outbox', entry)
    },
    async removeOutboxEntry(id) {
      await (await db()).delete('outbox', id)
    },
    async getMeta(key) {
      return (await db()).get('meta', key)
    },
    async setMeta(key, value) {
      await (await db()).put('meta', value, key)
    },
    async clear() {
      const database = await db()
      await Promise.all([
        database.clear('tasks'),
        database.clear('outbox'),
        database.clear('meta'),
      ])
    },
  }
}

export const localRepo = createLocalRepo()
