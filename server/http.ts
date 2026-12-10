import type { Queryable } from './db.js'
import type { SessionUser } from './auth.js'

export interface Ctx {
  db: Queryable
  req: Request
  url: URL
  params: Record<string, string>
  body: unknown
  user: SessionUser | null
  token: string | null
}

export type Handler = (ctx: Ctx) => Promise<Response> | Response

export class ApiError extends Error {
  status: number
  code: string
  details?: unknown
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  })

interface Route {
  method: string
  segments: string[]
  handler: Handler
  auth: boolean
}

export class Router {
  private routes: Route[] = []

  add(method: string, path: string, handler: Handler, options: { auth?: boolean } = {}): this {
    this.routes.push({
      method,
      segments: path.split('/').filter(Boolean),
      handler,
      auth: options.auth ?? true,
    })
    return this
  }

  match(method: string, pathname: string): { route: Route; params: Record<string, string> } | null {
    const parts = pathname.split('/').filter(Boolean)
    let methodMismatch = false
    for (const route of this.routes) {
      if (route.segments.length !== parts.length) continue
      const params: Record<string, string> = {}
      let ok = true
      for (let i = 0; i < route.segments.length; i += 1) {
        const seg = route.segments[i]
        const part = parts[i]
        if (seg.startsWith(':')) params[seg.slice(1)] = decodeURIComponent(part)
        else if (seg !== part) {
          ok = false
          break
        }
      }
      if (!ok) continue
      if (route.method !== method) {
        methodMismatch = true
        continue
      }
      return { route, params }
    }
    if (methodMismatch) throw new ApiError(405, 'method_not_allowed', 'Method not allowed for this route')
    return null
  }
}

export async function readJson(req: Request): Promise<unknown> {
  const text = await req.text()
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new ApiError(400, 'invalid_json', 'Request body must be valid JSON')
  }
}

export function requireUser(ctx: Ctx): SessionUser {
  if (!ctx.user) throw new ApiError(401, 'unauthenticated', 'Sign in required')
  return ctx.user
}

/** Same-origin check for state-changing requests, paired with SameSite=Lax cookies. */
export function assertSameOrigin(req: Request): void {
  const origin = req.headers.get('origin')
  if (!origin) return
  const host = req.headers.get('host')
  if (!host) return
  try {
    if (new URL(origin).host !== host) {
      throw new ApiError(403, 'cross_origin', 'Cross-origin request rejected')
    }
  } catch {
    throw new ApiError(403, 'cross_origin', 'Invalid origin header')
  }
}

export function asString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ApiError(400, 'invalid_field', `${field} is required`)
  }
  return value.trim()
}

export function asOptionalString(value: unknown): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') return null
  return value.trim() || null
}

export function asNumber(value: unknown, field: string): number {
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num)) throw new ApiError(400, 'invalid_field', `${field} must be a number`)
  return num
}
