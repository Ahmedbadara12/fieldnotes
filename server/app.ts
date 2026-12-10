import type { Queryable } from './db.js'
import { withTransaction } from './db.js'
import {
  ApiError,
  Router,
  asNumber,
  asOptionalString,
  asString,
  assertSameOrigin,
  json,
  readJson,
  requireUser,
  type Ctx,
} from './http.js'
import {
  clearedSessionCookie,
  createSession,
  deleteSession,
  hashPassword,
  readSessionCookie,
  sessionCookie,
  userForToken,
  verifyPassword,
} from './auth.js'

const router = new Router()

const MAX_LOGIN_ATTEMPTS = 10
const MAX_REGISTRATIONS_PER_HOUR = 5
const LOGIN_WINDOW_MINUTES = 15
const SESSION_MAX_AGE = 30 * 24 * 60 * 60

export type Role = 'owner' | 'member'
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const STATUSES = new Set(['backlog', 'today', 'done'])
const PRIORITIES = new Set(['low', 'normal', 'high'])

function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0].trim()
  return req.headers.get('x-real-ip') ?? 'unknown'
}

async function requireMembership(db: Queryable, userId: string, workspaceId: string): Promise<Role> {
  const { rows } = await db.query<{ role: Role }>(
    'SELECT role FROM memberships WHERE workspace_id = $1 AND user_id = $2',
    [workspaceId, userId],
  )
  if (!rows[0]) throw new ApiError(404, 'workspace_not_found', 'Workspace not found')
  return rows[0].role
}

async function requireOwner(db: Queryable, userId: string, workspaceId: string): Promise<Role> {
  const role = await requireMembership(db, userId, workspaceId)
  if (role !== 'owner') throw new ApiError(403, 'owner_required', 'Only a workspace owner can do this')
  return role
}

function mapTask(row: Record<string, unknown>) {
  return {
    id: row.id as string,
    title: row.title as string,
    notes: (row.notes as string | null) ?? '',
    status: row.status as string,
    priority: row.priority as string,
    position: Number(row.position),
    version: Number(row.version),
    createdBy: row.created_by as string,
    updatedBy: row.updated_by as string,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  }
}

async function recordEvent(
  db: Queryable,
  workspaceId: string,
  taskId: string | null,
  actorId: string,
  kind: 'created' | 'updated' | 'moved' | 'deleted' | 'commented',
  payload: Record<string, unknown>,
): Promise<void> {
  await db.query(
    'INSERT INTO task_events (workspace_id, task_id, actor_id, kind, payload) VALUES ($1, $2, $3, $4, $5)',
    [workspaceId, taskId, actorId, kind, JSON.stringify(payload)],
  )
}

// ---------------------------------------------------------------- auth

router.add('POST', '/api/auth/register', async (ctx) => {
  assertSameOrigin(ctx.req)
  const body = ctx.body as { email?: string; password?: string; displayName?: string }
  const email = asString(body.email, 'email').toLowerCase()
  const password = asString(body.password, 'password')
  const displayName = asOptionalString(body.displayName) ?? email.split('@')[0]
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new ApiError(400, 'invalid_email', 'Enter a valid email address')
  if (password.length < 10) throw new ApiError(400, 'weak_password', 'Password must be at least 10 characters')

  const ip = clientIp(ctx.req)
  const recent = await ctx.db.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM login_attempts WHERE ip = $1 AND attempted_at > now() - interval '1 hour'`,
    [ip],
  )
  if (Number(recent.rows[0]?.count ?? '0') >= MAX_REGISTRATIONS_PER_HOUR) {
    throw new ApiError(429, 'too_many_registrations', 'Too many sign-ups from this network. Try again later.')
  }
  await ctx.db.query('INSERT INTO login_attempts (email, ip, succeeded) VALUES ($1, $2, true)', [email, ip])

  const passwordHash = await hashPassword(password)
  const created = await withTransaction(ctx.db, async (tx) => {
    const existing = await tx.query('SELECT 1 FROM users WHERE lower(email) = $1', [email])
    if (existing.rows.length > 0) throw new ApiError(409, 'email_taken', 'An account with that email already exists')
    const { rows } = await tx.query<{ id: string; email: string; display_name: string }>(
      'INSERT INTO users (email, password_hash, display_name) VALUES ($1, $2, $3) RETURNING id, email, display_name',
      [email, passwordHash, displayName],
    )
    const user = rows[0]
    const workspace = await tx.query<{ id: string }>(
      'INSERT INTO workspaces (name, created_by) VALUES ($1, $2) RETURNING id',
      [`${displayName}'s board`, user.id],
    )
    await tx.query('INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1, $2, $3)', [
      workspace.rows[0].id,
      user.id,
      'owner',
    ])
    return user
  })

  const session = await createSession(ctx.db, created.id)
  return json(
    { user: { id: created.id, email: created.email, displayName: created.display_name } },
    201,
    { 'set-cookie': sessionCookie(session.token, SESSION_MAX_AGE) },
  )
}, { auth: false })

router.add('POST', '/api/auth/login', async (ctx) => {
  assertSameOrigin(ctx.req)
  const body = ctx.body as { email?: string; password?: string }
  const email = asString(body.email, 'email').toLowerCase()
  const password = asString(body.password, 'password')
  const ip = clientIp(ctx.req)

  const attempts = await ctx.db.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM login_attempts
      WHERE lower(email) = $1 AND succeeded = false AND attempted_at > now() - ($2 || ' minutes')::interval`,
    [email, String(LOGIN_WINDOW_MINUTES)],
  )
  if (Number(attempts.rows[0]?.count ?? '0') >= MAX_LOGIN_ATTEMPTS) {
    throw new ApiError(429, 'too_many_attempts', 'Too many failed sign-in attempts. Try again later.')
  }

  const { rows } = await ctx.db.query<{ id: string; email: string; display_name: string; password_hash: string }>(
    'SELECT id, email, display_name, password_hash FROM users WHERE lower(email) = $1',
    [email],
  )
  const user = rows[0]
  const ok = user ? await verifyPassword(password, user.password_hash) : false
  await ctx.db.query('INSERT INTO login_attempts (email, ip, succeeded) VALUES ($1, $2, $3)', [email, ip, ok])
  if (!ok || !user) throw new ApiError(401, 'invalid_credentials', 'Email or password is incorrect')

  const session = await createSession(ctx.db, user.id)
  return json(
    { user: { id: user.id, email: user.email, displayName: user.display_name } },
    200,
    { 'set-cookie': sessionCookie(session.token, SESSION_MAX_AGE) },
  )
}, { auth: false })

router.add('POST', '/api/auth/logout', async (ctx) => {
  assertSameOrigin(ctx.req)
  if (ctx.token) await deleteSession(ctx.db, ctx.token)
  return json({ ok: true }, 200, { 'set-cookie': clearedSessionCookie() })
}, { auth: false })

router.add('GET', '/api/me', async (ctx) => {
  const user = requireUser(ctx)
  const { rows } = await ctx.db.query<{ id: string; name: string; role: Role; member_count: string }>(
    `SELECT w.id, w.name, m.role, count(m2.user_id)::text AS member_count
       FROM workspaces w
       JOIN memberships m ON m.workspace_id = w.id AND m.user_id = $1
       JOIN memberships m2 ON m2.workspace_id = w.id
      GROUP BY w.id, w.name, m.role
      ORDER BY w.created_at`,
    [user.id],
  )
  return json({
    user,
    workspaces: rows.map((row) => ({
      id: row.id,
      name: row.name,
      role: row.role,
      memberCount: Number(row.member_count),
    })),
  })
})

// ---------------------------------------------------------- workspaces

router.add('POST', '/api/workspaces', async (ctx) => {
  assertSameOrigin(ctx.req)
  const user = requireUser(ctx)
  if (user.isDemo) {
    throw new ApiError(403, 'demo_restricted', 'The shared demo account lives in one demo workspace')
  }
  const body = ctx.body as { name?: string }
  const name = asString(body.name, 'name')
  const workspace = await withTransaction(ctx.db, async (tx) => {
    const { rows } = await tx.query<{ id: string; name: string }>(
      'INSERT INTO workspaces (name, created_by) VALUES ($1, $2) RETURNING id, name',
      [name, user.id],
    )
    await tx.query('INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1, $2, $3)', [
      rows[0].id,
      user.id,
      'owner',
    ])
    return rows[0]
  })
  return json({ workspace: { id: workspace.id, name: workspace.name, role: 'owner', memberCount: 1 } }, 201)
})

router.add('GET', '/api/workspaces/:workspaceId/members', async (ctx) => {
  const user = requireUser(ctx)
  await requireMembership(ctx.db, user.id, ctx.params.workspaceId)
  const { rows } = await ctx.db.query(
    `SELECT m.user_id, u.email, u.display_name, m.role, m.created_at
       FROM memberships m JOIN users u ON u.id = m.user_id
      WHERE m.workspace_id = $1 ORDER BY m.created_at`,
    [ctx.params.workspaceId],
  )
  return json({
    members: rows.map((row) => ({
      userId: row.user_id,
      email: row.email,
      displayName: row.display_name,
      role: row.role,
      joinedAt: row.created_at,
    })),
  })
})

router.add('POST', '/api/workspaces/:workspaceId/members', async (ctx) => {
  assertSameOrigin(ctx.req)
  const user = requireUser(ctx)
  await requireOwner(ctx.db, user.id, ctx.params.workspaceId)
  if (user.isDemo) {
    throw new ApiError(403, 'demo_restricted', 'The shared demo account cannot invite anyone')
  }
  const body = ctx.body as { email?: string; role?: string }
  const email = asString(body.email, 'email').toLowerCase()
  const role: Role = body.role === 'owner' ? 'owner' : 'member'
  const { rows } = await ctx.db.query<{ id: string; display_name: string; is_demo: boolean }>(
    'SELECT id, display_name, is_demo FROM users WHERE lower(email) = $1',
    [email],
  )
  const invitee = rows[0]
  if (!invitee) throw new ApiError(404, 'user_not_found', 'No account with that email. Ask them to register first.')
  if (invitee.is_demo) {
    throw new ApiError(403, 'demo_account', 'The shared demo account cannot join a real workspace')
  }
  await ctx.db.query(
    `INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1, $2, $3)
     ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
    [ctx.params.workspaceId, invitee.id, role],
  )
  return json({ member: { userId: invitee.id, email, displayName: invitee.display_name, role } }, 201)
})

router.add('DELETE', '/api/workspaces/:workspaceId/members/:userId', async (ctx) => {
  assertSameOrigin(ctx.req)
  const user = requireUser(ctx)
  await requireOwner(ctx.db, user.id, ctx.params.workspaceId)
  if (ctx.params.userId === user.id) throw new ApiError(400, 'cannot_remove_self', 'You cannot remove yourself')
  const { rows } = await ctx.db.query(
    'DELETE FROM memberships WHERE workspace_id = $1 AND user_id = $2 RETURNING user_id',
    [ctx.params.workspaceId, ctx.params.userId],
  )
  if (rows.length === 0) throw new ApiError(404, 'member_not_found', 'Member not found')
  return json({ ok: true })
})

// --------------------------------------------------------------- tasks

router.add('GET', '/api/workspaces/:workspaceId/tasks', async (ctx) => {
  const user = requireUser(ctx)
  await requireMembership(ctx.db, user.id, ctx.params.workspaceId)
  const since = ctx.url.searchParams.get('since')
  const { rows } = await ctx.db.query(
    `SELECT id, title, notes, status, priority, position, version, created_by, updated_by, created_at, updated_at
       FROM tasks
      WHERE workspace_id = $1 AND deleted_at IS NULL
        AND ($2::timestamptz IS NULL OR updated_at > $2::timestamptz)
      ORDER BY position, created_at`,
    [ctx.params.workspaceId, since],
  )
  return json({ tasks: rows.map(mapTask) })
})

router.add('POST', '/api/workspaces/:workspaceId/tasks', async (ctx) => {
  assertSameOrigin(ctx.req)
  const user = requireUser(ctx)
  await requireMembership(ctx.db, user.id, ctx.params.workspaceId)
  const body = ctx.body as {
    title?: string
    notes?: string
    status?: string
    priority?: string
    clientId?: string
  }
  const title = asString(body.title, 'title')
  const status = body.status && STATUSES.has(body.status) ? body.status : 'backlog'
  const priority = body.priority && PRIORITIES.has(body.priority) ? body.priority : 'normal'
  // Idempotency key from the client. A create whose response was lost gets
  // retried by the outbox; the unique (workspace_id, client_id) index turns
  // that retry into a no-op update instead of a second row.
  const clientId = typeof body.clientId === 'string' && UUID_PATTERN.test(body.clientId) ? body.clientId : null

  const { task, inserted } = await withTransaction(ctx.db, async (tx) => {
    const { rows } = await tx.query(
      `INSERT INTO tasks (workspace_id, client_id, title, notes, status, priority, position, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6,
         COALESCE((SELECT max(position) + 1 FROM tasks WHERE workspace_id = $1), 0), $7, $7)
       ON CONFLICT (workspace_id, client_id) WHERE client_id IS NOT NULL
       DO UPDATE SET updated_at = tasks.updated_at
       RETURNING id, title, notes, status, priority, position, version, created_by, updated_by, created_at, updated_at,
         (xmax = 0) AS inserted`,
      [ctx.params.workspaceId, clientId, title, asOptionalString(body.notes), status, priority, user.id],
    )
    const row = rows[0] as Record<string, unknown> & { inserted?: boolean }
    const inserted = row.inserted === true
    delete row.inserted
    if (inserted) {
      await recordEvent(tx, ctx.params.workspaceId, String(row.id), user.id, 'created', { title, status })
    }
    return { task: row, inserted }
  })
  return json({ task: mapTask(task) }, inserted ? 201 : 200)
})

router.add('PATCH', '/api/workspaces/:workspaceId/tasks/:taskId', async (ctx) => {
  assertSameOrigin(ctx.req)
  const user = requireUser(ctx)
  await requireMembership(ctx.db, user.id, ctx.params.workspaceId)
  const body = ctx.body as {
    title?: string
    notes?: string
    status?: string
    priority?: string
    position?: unknown
    version?: unknown
  }
  if (body.version === undefined) {
    throw new ApiError(428, 'version_required', 'Send the task version you edited, so concurrent edits cannot overwrite each other')
  }
  const expectedVersion = asNumber(body.version, 'version')
  const status = body.status && STATUSES.has(body.status) ? body.status : null
  const priority = body.priority && PRIORITIES.has(body.priority) ? body.priority : null
  const position = body.position === undefined ? null : asNumber(body.position, 'position')

  const updated = await withTransaction(ctx.db, async (tx) => {
    const current = await tx.query(
      `SELECT id, title, notes, status, priority, position, version, created_by, updated_by, created_at, updated_at
         FROM tasks WHERE id = $1 AND workspace_id = $2 AND deleted_at IS NULL`,
      [ctx.params.taskId, ctx.params.workspaceId],
    )
    const existing = current.rows[0]
    if (!existing) throw new ApiError(404, 'task_not_found', 'Task not found')
    if (Number(existing.version) !== expectedVersion) {
      // 409 carries the current row so the client can show both versions and let
      // the person decide, instead of silently winning the race.
      throw new ApiError(409, 'version_conflict', 'Someone else changed this task first', { task: mapTask(existing) })
    }
    const { rows } = await tx.query(
      `UPDATE tasks
          SET title = COALESCE($3, title),
              notes = COALESCE($4, notes),
              status = COALESCE($5, status),
              priority = COALESCE($6, priority),
              position = COALESCE($7, position),
              version = version + 1,
              updated_by = $8,
              updated_at = now()
        WHERE id = $1 AND workspace_id = $2
        RETURNING id, title, notes, status, priority, position, version, created_by, updated_by, created_at, updated_at`,
      [
        ctx.params.taskId,
        ctx.params.workspaceId,
        asOptionalString(body.title),
        body.notes === undefined ? null : (body.notes ?? ''),
        status,
        priority,
        position,
        user.id,
      ],
    )
    const kind = status && status !== existing.status ? 'moved' : 'updated'
    await recordEvent(tx, ctx.params.workspaceId, String(rows[0].id), user.id, kind, {
      status: rows[0].status,
      version: rows[0].version,
    })
    return rows[0]
  })
  return json({ task: mapTask(updated) })
})

router.add('DELETE', '/api/workspaces/:workspaceId/tasks/:taskId', async (ctx) => {
  assertSameOrigin(ctx.req)
  const user = requireUser(ctx)
  await requireOwner(ctx.db, user.id, ctx.params.workspaceId)
  const { rows } = await ctx.db.query(
    `UPDATE tasks SET deleted_at = now(), version = version + 1, updated_by = $3
      WHERE id = $1 AND workspace_id = $2 AND deleted_at IS NULL
      RETURNING id`,
    [ctx.params.taskId, ctx.params.workspaceId, user.id],
  )
  if (rows.length === 0) throw new ApiError(404, 'task_not_found', 'Task not found')
  await recordEvent(ctx.db, ctx.params.workspaceId, ctx.params.taskId, user.id, 'deleted', {})
  return json({ ok: true })
})

// -------------------------------------------------------------- events

router.add('GET', '/api/workspaces/:workspaceId/events', async (ctx) => {
  const user = requireUser(ctx)
  await requireMembership(ctx.db, user.id, ctx.params.workspaceId)
  const since = Number(ctx.url.searchParams.get('since') ?? '0')
  // `wait` turns this into a long poll: the function holds the request open for
  // a few seconds so the board learns about a teammate's change immediately
  // instead of on the next timer tick. Vercel caps a function's runtime, so the
  // wait is deliberately short and the client simply asks again.
  const waitSeconds = Math.min(Math.max(Number(ctx.url.searchParams.get('wait') ?? '0'), 0), 20)
  const deadline = Date.now() + waitSeconds * 1000

  const load = async () =>
    ctx.db.query(
      `SELECT e.id, e.task_id, e.kind, e.payload, e.created_at, e.actor_id, u.display_name AS actor_name
         FROM task_events e JOIN users u ON u.id = e.actor_id
        WHERE e.workspace_id = $1 AND e.id > $2
        ORDER BY e.id
        LIMIT 200`,
      [ctx.params.workspaceId, Number.isFinite(since) ? since : 0],
    )

  let result = await load()
  while (result.rows.length === 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    result = await load()
  }

  const rows = result.rows
  return json({
    events: rows.map((row) => ({
      id: Number(row.id),
      taskId: row.task_id,
      kind: row.kind,
      payload: row.payload,
      actorId: row.actor_id,
      actorName: row.actor_name,
      createdAt: row.created_at,
    })),
    cursor: rows.length > 0 ? Number(rows[rows.length - 1].id) : Number.isFinite(since) ? since : 0,
  })
})

// ------------------------------------------------------------ presence

const PRESENCE_WINDOW_SECONDS = 45

router.add('POST', '/api/workspaces/:workspaceId/presence', async (ctx) => {
  assertSameOrigin(ctx.req)
  const user = requireUser(ctx)
  await requireMembership(ctx.db, user.id, ctx.params.workspaceId)
  await ctx.db.query(
    `INSERT INTO presence (workspace_id, user_id, last_seen) VALUES ($1, $2, now())
     ON CONFLICT (workspace_id, user_id) DO UPDATE SET last_seen = now()`,
    [ctx.params.workspaceId, user.id],
  )
  const { rows } = await ctx.db.query(
    `SELECT u.id, u.display_name, p.last_seen
       FROM presence p JOIN users u ON u.id = p.user_id
      WHERE p.workspace_id = $1 AND p.last_seen > now() - ($2 || ' seconds')::interval
      ORDER BY p.last_seen DESC`,
    [ctx.params.workspaceId, String(PRESENCE_WINDOW_SECONDS)],
  )
  return json({
    present: rows.map((row) => ({ userId: row.id, displayName: row.display_name, lastSeen: row.last_seen })),
  })
})

// ------------------------------------------------------------ comments

router.add('GET', '/api/workspaces/:workspaceId/tasks/:taskId/comments', async (ctx) => {
  const user = requireUser(ctx)
  await requireMembership(ctx.db, user.id, ctx.params.workspaceId)
  const { rows } = await ctx.db.query(
    `SELECT c.id, c.body, c.created_at, c.author_id, u.display_name AS author_name
       FROM comments c JOIN users u ON u.id = c.author_id
      WHERE c.task_id = $1 AND c.workspace_id = $2
      ORDER BY c.created_at`,
    [ctx.params.taskId, ctx.params.workspaceId],
  )
  return json({
    comments: rows.map((row) => ({
      id: row.id,
      body: row.body,
      authorId: row.author_id,
      authorName: row.author_name,
      createdAt: row.created_at,
    })),
  })
})

router.add('POST', '/api/workspaces/:workspaceId/tasks/:taskId/comments', async (ctx) => {
  assertSameOrigin(ctx.req)
  const user = requireUser(ctx)
  await requireMembership(ctx.db, user.id, ctx.params.workspaceId)
  const body = ctx.body as { body?: string }
  const text = asString(body.body, 'body')
  const task = await ctx.db.query('SELECT id FROM tasks WHERE id = $1 AND workspace_id = $2 AND deleted_at IS NULL', [
    ctx.params.taskId,
    ctx.params.workspaceId,
  ])
  if (task.rows.length === 0) throw new ApiError(404, 'task_not_found', 'Task not found')
  const { rows } = await ctx.db.query(
    `INSERT INTO comments (workspace_id, task_id, author_id, body) VALUES ($1, $2, $3, $4)
     RETURNING id, body, created_at, author_id`,
    [ctx.params.workspaceId, ctx.params.taskId, user.id, text],
  )
  await recordEvent(ctx.db, ctx.params.workspaceId, ctx.params.taskId, user.id, 'commented', { body: text })
  return json(
    {
      comment: {
        id: rows[0].id,
        body: rows[0].body,
        authorId: rows[0].author_id,
        authorName: user.displayName,
        createdAt: rows[0].created_at,
      },
    },
    201,
  )
})

// ------------------------------------------------------------ dispatch

export interface AppOptions {
  db: Queryable
}

export async function handleRequest(req: Request, options: AppOptions): Promise<Response> {
  const url = new URL(req.url)
  try {
    const match = router.match(req.method, url.pathname)
    if (!match) return json({ error: { code: 'not_found', message: 'Not found' } }, 404)

    const token = readSessionCookie(req.headers.get('cookie'))
    const user = token ? await userForToken(options.db, token) : null
    if (match.route.auth && !user) {
      return json({ error: { code: 'unauthenticated', message: 'Sign in required' } }, 401)
    }

    const method = req.method
    const body = method === 'GET' || method === 'HEAD' ? {} : await readJson(req)
    const ctx: Ctx = { db: options.db, req, url, params: match.params, body, user, token }
    return await match.route.handler(ctx)
  } catch (error) {
    if (error instanceof ApiError) {
      return json({ error: { code: error.code, message: error.message, details: error.details } }, error.status)
    }
    console.error('unhandled api error', error)
    return json({ error: { code: 'internal_error', message: 'Something went wrong' } }, 500)
  }
}

export { router }
