import type { Task } from '../../data/types'

const CHANNEL_NAME = 'fieldnotes-board'

function channel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null
  try {
    return new BroadcastChannel(CHANNEL_NAME)
  } catch {
    return null
  }
}

/** Keeps two open tabs of the same board in step without a round trip. */
export function broadcastTask(task: Task): void {
  const bus = channel()
  if (!bus) return
  bus.postMessage({ type: 'task', task })
  bus.close()
}

export function subscribeToBroadcast(handler: (task: Task) => void): () => void {
  const bus = channel()
  if (!bus) return () => {}
  const listener = (event: MessageEvent<{ type: string; task?: Task }>) => {
    if (event.data?.type === 'task' && event.data.task) handler(event.data.task)
  }
  bus.addEventListener('message', listener)
  return () => {
    bus.removeEventListener('message', listener)
    bus.close()
  }
}
