import { describe, expect, it, vi } from 'vitest'
import { CHUNK_RELOAD_KEY, loadWithRetry } from './chunkReload'

function makeStorage(initial?: string) {
  const data = new Map<string, string>()
  if (initial) data.set(CHUNK_RELOAD_KEY, initial)
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}

describe('loadWithRetry', () => {
  it('returns the module and clears the guard on success', async () => {
    const storage = makeStorage('1000')
    const reload = vi.fn()
    await expect(loadWithRetry(async () => 'module', { reload, storage })).resolves.toBe('module')
    expect(reload).not.toHaveBeenCalled()
    expect(storage.getItem(CHUNK_RELOAD_KEY)).toBeNull()
  })

  it('reloads once when a chunk is missing, and does not settle', async () => {
    const storage = makeStorage()
    const reload = vi.fn()
    const result = loadWithRetry(async () => {
      throw new Error('Failed to fetch dynamically imported module')
    }, { reload, storage, now: () => 5_000 })

    const settled = await Promise.race([result.then(() => 'settled').catch(() => 'rejected'), Promise.resolve('pending')])
    expect(settled).toBe('pending')
    expect(reload).toHaveBeenCalledTimes(1)
    expect(storage.getItem(CHUNK_RELOAD_KEY)).toBe('5000')
  })

  it('purges the old build before reloading, so a stale shell cannot survive', async () => {
    const storage = makeStorage()
    const order: string[] = []
    const reload = vi.fn(() => void order.push('reload'))
    const purge = vi.fn(async () => {
      order.push('purge')
    })

    void loadWithRetry(
      async () => {
        throw new Error('Failed to fetch dynamically imported module')
      },
      { reload, storage, now: () => 9_000, purge },
    )

    await vi.waitFor(() => expect(order).toEqual(['purge', 'reload']))
    expect(purge).toHaveBeenCalledTimes(1)
  })

  it('rethrows when it failed again inside the window, so the boundary shows it', async () => {
    const storage = makeStorage('5000')
    const reload = vi.fn()
    await expect(
      loadWithRetry(async () => {
        throw new Error('still missing')
      }, { reload, storage, now: () => 7_000 }),
    ).rejects.toThrow('still missing')
    expect(reload).not.toHaveBeenCalled()
    expect(storage.getItem(CHUNK_RELOAD_KEY)).toBeNull()
  })
})
