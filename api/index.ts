import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleRequest } from '../server/app.js'
import { getDb } from '../server/db.js'

export const config = { runtime: 'nodejs' }

function toHeaders(req: VercelRequest): Headers {
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') headers.set(key, value)
    else if (Array.isArray(value)) headers.set(key, value.join(', '))
  }
  return headers
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const host = req.headers.host ?? 'localhost'
  const incoming = new URL(req.url ?? '/', `https://${host}`)
  // vercel.json rewrites every /api/* request here with the tail in __apiPath,
  // so one function serves the whole API surface.
  const tail = incoming.searchParams.get('__apiPath')
  const pathname = tail ? `/api/${tail}` : incoming.pathname
  const url = new URL(pathname, `https://${host}`)

  const method = req.method ?? 'GET'
  const hasBody = method !== 'GET' && method !== 'HEAD'
  const body = hasBody ? (typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {})) : undefined

  const request = new Request(url, { method, headers: toHeaders(req), body })
  const response = await handleRequest(request, { db: getDb() })
  res.status(response.status)
  response.headers.forEach((value, key) => res.setHeader(key, value))
  res.send(await response.text())
}
