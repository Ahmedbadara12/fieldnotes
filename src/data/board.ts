const KEY = 'fieldnotes:board-id'

/**
 * The remote store is shared by everyone using the demo API, so every browser
 * gets its own namespaced board id. It lives in localStorage, not IndexedDB, so
 * a "reset everything" can keep the same board identity.
 */
export function getBoardId(): string {
  if (typeof window === 'undefined') return 'server-board'
  const existing = window.localStorage.getItem(KEY)
  if (existing) return existing
  const id = `board-${randomId().slice(0, 12)}`
  window.localStorage.setItem(KEY, id)
  return id
}

export function resetBoardId(): string {
  const id = `board-${randomId().slice(0, 12)}`
  window.localStorage.setItem(KEY, id)
  return id
}

export function randomId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `id-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`
}
