// @vitest-environment node
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { handleRequest } from '../app.js'
import type { Queryable } from '../db.js'

let pg: PGlite
let db: Queryable

beforeAll(async () => {
  pg = new PGlite()
  db = pg as unknown as Queryable
  const schema = await readFile(new URL('../schema.sql', import.meta.url), 'utf8')
  await pg.exec(schema)
})

afterAll(async () => {
  await pg.close()
})

interface CallResult {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- assertions read arbitrary JSON shapes
  body: any
  status: number
  cookie: string | null
}

let ipCounter = 0

async function call(
  method: string,
  path: string,
  options: { body?: unknown; cookie?: string | null; ip?: string } = {},
): Promise<CallResult> {
  // A fresh client address per call keeps the sign-up limit out of unrelated tests.
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-forwarded-for': options.ip ?? `10.1.${Math.floor(ipCounter / 250)}.${ipCounter++ % 250}`,
  }
  if (options.cookie) headers.cookie = options.cookie
  const response = await handleRequest(
    new Request(`https://fieldnotes.test${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }),
    { db },
  )
  const setCookie = response.headers.get('set-cookie')
  const text = await response.text()
  return {
    status: response.status,
    body: text ? JSON.parse(text) : null,
    cookie: setCookie ? setCookie.split(';')[0] : null,
  }
}

async function signUp(email: string) {
  const res = await call('POST', '/api/auth/register', {
    body: { email, password: 'correct-horse-battery', displayName: email.split('@')[0] },
  })
  expect(res.status).toBe(201)
  const me = await call('GET', '/api/me', { cookie: res.cookie })
  return { cookie: res.cookie as string, workspaceId: me.body.workspaces[0].id as string, userId: me.body.user.id as string }
}

describe('auth', () => {
  it('rejects unauthenticated reads', async () => {
    const res = await call('GET', '/api/me')
    expect(res.status).toBe(401)
  })

  it('registers, sets a session cookie and creates a personal workspace', async () => {
    const res = await call('POST', '/api/auth/register', {
      body: { email: 'Owner@Example.com', password: 'correct-horse-battery', displayName: 'Omar' },
    })
    expect(res.status).toBe(201)
    expect(res.cookie).toMatch(/^sid=/)
    const me = await call('GET', '/api/me', { cookie: res.cookie })
    expect(me.status).toBe(200)
    expect(me.body.user.email).toBe('owner@example.com')
    expect(me.body.workspaces).toHaveLength(1)
    expect(me.body.workspaces[0]).toMatchObject({ name: "Omar's board", role: 'owner', memberCount: 1 })
  })

  it('rejects a weak password and a duplicate email', async () => {
    const weak = await call('POST', '/api/auth/register', {
      body: { email: 'weak@example.com', password: 'short' },
    })
    expect(weak.status).toBe(400)
    expect(weak.body.error.code).toBe('weak_password')

    await signUp('dupe@example.com')
    const dupe = await call('POST', '/api/auth/register', {
      body: { email: 'dupe@example.com', password: 'correct-horse-battery' },
    })
    expect(dupe.status).toBe(409)
  })

  it('logs in with the right password and refuses the wrong one', async () => {
    await signUp('login@example.com')
    const bad = await call('POST', '/api/auth/login', {
      body: { email: 'login@example.com', password: 'not-the-password' },
    })
    expect(bad.status).toBe(401)
    const good = await call('POST', '/api/auth/login', {
      body: { email: 'login@example.com', password: 'correct-horse-battery' },
    })
    expect(good.status).toBe(200)
    expect(good.cookie).toBeTruthy()
  })

  it('logout clears the session', async () => {
    const owner = await signUp('logout@example.com')
    const out = await call('POST', '/api/auth/logout', { cookie: owner.cookie })
    expect(out.status).toBe(200)
    const me = await call('GET', '/api/me', { cookie: owner.cookie })
    expect(me.status).toBe(401)
  })
})

describe('workspace isolation', () => {
  it('hides another workspace from a signed-in outsider', async () => {
    const owner = await signUp('iso-owner@example.com')
    const outsider = await signUp('iso-outsider@example.com')

    const created = await call('POST', `/api/workspaces/${owner.workspaceId}/tasks`, {
      cookie: owner.cookie,
      body: { title: 'Private note' },
    })
    expect(created.status).toBe(201)
    const taskId = created.body.task.id as string

    const list = await call('GET', `/api/workspaces/${owner.workspaceId}/tasks`, { cookie: outsider.cookie })
    expect(list.status).toBe(404)

    const write = await call('POST', `/api/workspaces/${owner.workspaceId}/tasks`, {
      cookie: outsider.cookie,
      body: { title: 'Injected' },
    })
    expect(write.status).toBe(404)

    const patch = await call('PATCH', `/api/workspaces/${owner.workspaceId}/tasks/${taskId}`, {
      cookie: outsider.cookie,
      body: { title: 'Hijacked', version: 1 },
    })
    expect(patch.status).toBe(404)

    const comments = await call('GET', `/api/workspaces/${owner.workspaceId}/tasks/${taskId}/comments`, {
      cookie: outsider.cookie,
    })
    expect(comments.status).toBe(404)
  })

  it('only an owner can invite, and an invited member can then work in the board', async () => {
    const owner = await signUp('team-owner@example.com')
    const member = await signUp('team-member@example.com')

    const invite = await call('POST', `/api/workspaces/${owner.workspaceId}/members`, {
      cookie: owner.cookie,
      body: { email: 'team-member@example.com', role: 'member' },
    })
    expect(invite.status).toBe(201)

    const memberInvite = await call('POST', `/api/workspaces/${owner.workspaceId}/members`, {
      cookie: member.cookie,
      body: { email: 'team-owner@example.com' },
    })
    expect(memberInvite.status).toBe(403)
    expect(memberInvite.body.error.code).toBe('owner_required')

    const shared = await call('GET', `/api/workspaces/${owner.workspaceId}/tasks`, { cookie: member.cookie })
    expect(shared.status).toBe(200)

    const task = await call('POST', `/api/workspaces/${owner.workspaceId}/tasks`, {
      cookie: member.cookie,
      body: { title: 'Member task', status: 'today' },
    })
    expect(task.status).toBe(201)
    expect(task.body.task.status).toBe('today')
  })

  it('refuses to invite an email that has no account', async () => {
    const owner = await signUp('invite-owner@example.com')
    const res = await call('POST', `/api/workspaces/${owner.workspaceId}/members`, {
      cookie: owner.cookie,
      body: { email: 'nobody@example.com' },
    })
    expect(res.status).toBe(404)
  })
})

describe('tasks and optimistic concurrency', () => {
  it('increments the version and rejects a stale edit with 409 plus the current task', async () => {
    const owner = await signUp('version-owner@example.com')
    const created = await call('POST', `/api/workspaces/${owner.workspaceId}/tasks`, {
      cookie: owner.cookie,
      body: { title: 'Draft brief', notes: 'first pass' },
    })
    const task = created.body.task
    expect(task.version).toBe(1)

    const first = await call('PATCH', `/api/workspaces/${owner.workspaceId}/tasks/${task.id}`, {
      cookie: owner.cookie,
      body: { title: 'Draft brief v2', version: 1 },
    })
    expect(first.status).toBe(200)
    expect(first.body.task.version).toBe(2)
    expect(first.body.task.title).toBe('Draft brief v2')

    const stale = await call('PATCH', `/api/workspaces/${owner.workspaceId}/tasks/${task.id}`, {
      cookie: owner.cookie,
      body: { title: 'Draft brief v3', version: 1 },
    })
    expect(stale.status).toBe(409)
    expect(stale.body.error.code).toBe('version_conflict')
    expect(stale.body.error.details.task.version).toBe(2)
    expect(stale.body.error.details.task.title).toBe('Draft brief v2')
  })

  it('treats a retried create with the same client id as the same task', async () => {
    const owner = await signUp('idempotent@example.com')
    const clientId = '3f1d8f9a-1c2b-4d3e-9f10-abcdef123456'

    const first = await call('POST', `/api/workspaces/${owner.workspaceId}/tasks`, {
      cookie: owner.cookie,
      body: { title: 'Retried create', clientId },
    })
    expect(first.status).toBe(201)

    // The outbox retrying after a lost response: same client id, same task.
    const retry = await call('POST', `/api/workspaces/${owner.workspaceId}/tasks`, {
      cookie: owner.cookie,
      body: { title: 'Retried create', clientId },
    })
    expect(retry.status).toBe(200)
    expect(retry.body.task.id).toBe(first.body.task.id)

    const list = await call('GET', `/api/workspaces/${owner.workspaceId}/tasks`, { cookie: owner.cookie })
    expect(list.body.tasks.filter((task: { title: string }) => task.title === 'Retried create')).toHaveLength(1)
  })

  it('still creates two rows when two different client ids arrive', async () => {
    const owner = await signUp('distinct@example.com')
    const a = await call('POST', `/api/workspaces/${owner.workspaceId}/tasks`, {
      cookie: owner.cookie,
      body: { title: 'Same name', clientId: '11111111-1111-4111-8111-111111111111' },
    })
    const b = await call('POST', `/api/workspaces/${owner.workspaceId}/tasks`, {
      cookie: owner.cookie,
      body: { title: 'Same name', clientId: '22222222-2222-4222-8222-222222222222' },
    })
    expect(a.status).toBe(201)
    expect(b.status).toBe(201)
    expect(a.body.task.id).not.toBe(b.body.task.id)
  })

  it('requires a version on patch', async () => {
    const owner = await signUp('noversion@example.com')
    const created = await call('POST', `/api/workspaces/${owner.workspaceId}/tasks`, {
      cookie: owner.cookie,
      body: { title: 'Task' },
    })
    const res = await call('PATCH', `/api/workspaces/${owner.workspaceId}/tasks/${created.body.task.id}`, {
      cookie: owner.cookie,
      body: { title: 'Task edited' },
    })
    expect(res.status).toBe(428)
  })

  it('soft-deletes a task so it disappears from the board', async () => {
    const owner = await signUp('delete@example.com')
    const created = await call('POST', `/api/workspaces/${owner.workspaceId}/tasks`, {
      cookie: owner.cookie,
      body: { title: 'Temporary' },
    })
    const taskId = created.body.task.id as string

    const removed = await call('DELETE', `/api/workspaces/${owner.workspaceId}/tasks/${taskId}`, {
      cookie: owner.cookie,
    })
    expect(removed.status).toBe(200)

    const list = await call('GET', `/api/workspaces/${owner.workspaceId}/tasks`, { cookie: owner.cookie })
    expect(list.body.tasks.map((t: { id: string }) => t.id)).not.toContain(taskId)

    const patch = await call('PATCH', `/api/workspaces/${owner.workspaceId}/tasks/${taskId}`, {
      cookie: owner.cookie,
      body: { title: 'Zombie', version: 1 },
    })
    expect(patch.status).toBe(404)
  })
})

describe('activity feed and comments', () => {
  it('records created, moved and commented events in order', async () => {
    const owner = await signUp('feed@example.com')
    const created = await call('POST', `/api/workspaces/${owner.workspaceId}/tasks`, {
      cookie: owner.cookie,
      body: { title: 'Ship release notes' },
    })
    const task = created.body.task

    await call('PATCH', `/api/workspaces/${owner.workspaceId}/tasks/${task.id}`, {
      cookie: owner.cookie,
      body: { status: 'done', version: task.version },
    })
    await call('POST', `/api/workspaces/${owner.workspaceId}/tasks/${task.id}/comments`, {
      cookie: owner.cookie,
      body: { body: 'Published to the changelog.' },
    })

    const events = await call('GET', `/api/workspaces/${owner.workspaceId}/events`, { cookie: owner.cookie })
    expect(events.status).toBe(200)
    const kinds = events.body.events.map((e: { kind: string }) => e.kind)
    expect(kinds).toEqual(['created', 'moved', 'commented'])

    const comments = await call('GET', `/api/workspaces/${owner.workspaceId}/tasks/${task.id}/comments`, {
      cookie: owner.cookie,
    })
    expect(comments.body.comments).toHaveLength(1)
    expect(comments.body.comments[0].body).toBe('Published to the changelog.')
  })

  it('rejects an empty comment', async () => {
    const owner = await signUp('empty-comment@example.com')
    const created = await call('POST', `/api/workspaces/${owner.workspaceId}/tasks`, {
      cookie: owner.cookie,
      body: { title: 'Task' },
    })
    const res = await call('POST', `/api/workspaces/${owner.workspaceId}/tasks/${created.body.task.id}/comments`, {
      cookie: owner.cookie,
      body: { body: '   ' },
    })
    expect(res.status).toBe(400)
  })
})

describe('cross-site writes', () => {
  it('rejects a write that a browser marks as coming from another site', async () => {
    const owner = await signUp('csrf@example.com')
    const response = await handleRequest(
      new Request(`https://fieldnotes.test/api/workspaces/${owner.workspaceId}/tasks`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: owner.cookie,
          host: 'fieldnotes.test',
          origin: 'https://evil.example',
          'x-forwarded-for': '10.9.9.9',
        },
        body: JSON.stringify({ title: 'Forged' }),
      }),
      { db },
    )
    expect(response.status).toBe(403)
  })
})

describe('demo accounts', () => {
  it('cannot create a second workspace or invite anyone', async () => {
    const owner = await signUp('demo-owner@example.com')
    const stranger = await signUp('demo-stranger@example.com')
    await db.query('UPDATE users SET is_demo = true WHERE id = $1', [owner.userId])

    const workspace = await call('POST', '/api/workspaces', {
      cookie: owner.cookie,
      body: { name: 'Second board' },
    })
    expect(workspace.status).toBe(403)
    expect(workspace.body.error.code).toBe('demo_restricted')

    const invite = await call('POST', `/api/workspaces/${owner.workspaceId}/members`, {
      cookie: owner.cookie,
      body: { email: 'demo-stranger@example.com' },
    })
    expect(invite.status).toBe(403)
    expect(invite.body.error.code).toBe('demo_restricted')

    // The real account still works normally.
    const realInvite = await call('POST', `/api/workspaces/${stranger.workspaceId}/members`, {
      cookie: stranger.cookie,
      body: { email: 'demo-owner@example.com' },
    })
    expect(realInvite.status).toBe(403)
    expect(realInvite.body.error.code).toBe('demo_account')
  })
})

describe('live board', () => {
  it('reports who else is on the board', async () => {
    const owner = await signUp('live-owner@example.com')
    const mate = await signUp('live-mate@example.com')
    await call('POST', `/api/workspaces/${owner.workspaceId}/members`, {
      cookie: owner.cookie,
      body: { email: 'live-mate@example.com' },
    })

    const first = await call('POST', `/api/workspaces/${owner.workspaceId}/presence`, { cookie: owner.cookie })
    expect(first.status).toBe(200)
    expect(first.body.present).toHaveLength(1)
    expect(first.body.present[0].displayName).toBe('live-owner')

    const second = await call('POST', `/api/workspaces/${owner.workspaceId}/presence`, { cookie: mate.cookie })
    const names = second.body.present.map((person: { displayName: string }) => person.displayName).sort()
    expect(names).toEqual(['live-mate', 'live-owner'])
  })

  it('returns new events with a cursor the client can poll from', async () => {
    const owner = await signUp('poll@example.com')
    const created = await call('POST', `/api/workspaces/${owner.workspaceId}/tasks`, {
      cookie: owner.cookie,
      body: { title: 'First' },
    })
    expect(created.status).toBe(201)

    const first = await call('GET', `/api/workspaces/${owner.workspaceId}/events?since=0&wait=0`, {
      cookie: owner.cookie,
    })
    expect(first.body.events).toHaveLength(1)
    expect(first.body.cursor).toBe(first.body.events[0].id)

    const quiet = await call('GET', `/api/workspaces/${owner.workspaceId}/events?since=${first.body.cursor}&wait=0`, {
      cookie: owner.cookie,
    })
    expect(quiet.body.events).toHaveLength(0)
    expect(quiet.body.cursor).toBe(first.body.cursor)

    await call('POST', `/api/workspaces/${owner.workspaceId}/tasks`, { cookie: owner.cookie, body: { title: 'Second' } })
    const next = await call('GET', `/api/workspaces/${owner.workspaceId}/events?since=${quiet.body.cursor}&wait=1`, {
      cookie: owner.cookie,
    })
    expect(next.body.events).toHaveLength(1)
    expect(next.body.events[0].kind).toBe('created')
  })
})
