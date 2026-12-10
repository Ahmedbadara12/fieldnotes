import { lazy, type ComponentType } from 'react'

/** Marks that we already reloaded once for a missing chunk. */
export const CHUNK_RELOAD_KEY = 'fieldnotes.chunk-reload'

export interface RetryOptions {
  reload: () => void
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  now?: () => number
  /** A second failure inside this window means the reload did not help. */
  windowMs?: number
}

/**
 * A deploy replaces the hashed chunk files. A tab that was open before the
 * deploy asks for a file that no longer exists, and the route never loads.
 * Reloading once picks up the new index.html and its chunk names; a second
 * failure inside the window is a real error and goes to the boundary instead
 * of looping.
 */
export async function loadWithRetry<T>(load: () => Promise<T>, options: RetryOptions): Promise<T> {
  try {
    const value = await load()
    options.storage.removeItem(CHUNK_RELOAD_KEY)
    return value
  } catch (error) {
    const last = Number(options.storage.getItem(CHUNK_RELOAD_KEY) ?? 0)
    const now = options.now?.() ?? Date.now()
    const windowMs = options.windowMs ?? 10_000
    if (last && now - last < windowMs) {
      options.storage.removeItem(CHUNK_RELOAD_KEY)
      throw error
    }
    options.storage.setItem(CHUNK_RELOAD_KEY, String(now))
    options.reload()
    return new Promise<T>(() => {})
  }
}

export function lazyWithRetry(load: () => Promise<{ default: ComponentType }>) {
  return lazy(() =>
    loadWithRetry(load, {
      reload: () => window.location.reload(),
      storage: window.sessionStorage,
    }),
  )
}
