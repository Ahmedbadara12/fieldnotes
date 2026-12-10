import { randomBytes, scrypt as scryptCb } from 'node:crypto'
import { promisify } from 'node:util'
import { Client } from 'pg'

/**
 * Creates (or resets) the shared demo board.
 *
 * The demo accounts are the only users with is_demo = true, and the API refuses
 * to let them create workspaces or invite anyone, so a visitor using them can
 * only ever reach this one board. Running this script again wipes everything the
 * visitors changed and puts the sample tasks back.
 */
const scrypt = promisify(scryptCb)
const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? 'demo-password-2026'
const OWNER_EMAIL = 'owner@demo.fieldnotes.dev'
const MEMBER_EMAIL = 'member@demo.fieldnotes.dev'
const WORKSPACE_NAME = 'Demo workspace'

async function hashPassword(password) {
  const salt = randomBytes(16)
  const derived = await scrypt(password, salt, 64)
  return `scrypt$${salt.toString('base64')}$${derived.toString('base64')}`
}

async function upsertUser(client, email, displayName, passwordHash) {
  const { rows } = await client.query(
    `INSERT INTO users (email, password_hash, display_name, is_demo)
     VALUES ($1, $2, $3, true)
     ON CONFLICT (lower(email)) DO UPDATE
       SET password_hash = EXCLUDED.password_hash,
           display_name = EXCLUDED.display_name,
           is_demo = true
     RETURNING id`,
    [email, passwordHash, displayName],
  )
  return rows[0].id
}

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is required')
  process.exit(1)
}

const client = new Client({ connectionString: url })
await client.connect()
try {
  const passwordHash = await hashPassword(DEMO_PASSWORD)
  const ownerId = await upsertUser(client, OWNER_EMAIL, 'Demo Owner', passwordHash)
  const memberId = await upsertUser(client, MEMBER_EMAIL, 'Demo Member', passwordHash)

  const existing = await client.query(
    `SELECT w.id FROM workspaces w
       JOIN memberships m ON m.workspace_id = w.id
      WHERE w.name = $1 AND m.user_id = $2`,
    [WORKSPACE_NAME, ownerId],
  )
  let workspaceId = existing.rows[0]?.id
  if (!workspaceId) {
    const created = await client.query('INSERT INTO workspaces (name, created_by) VALUES ($1, $2) RETURNING id', [
      WORKSPACE_NAME,
      ownerId,
    ])
    workspaceId = created.rows[0].id
  }

  // Anything else the demo accounts own is leftover from an earlier run.
  await client.query(`DELETE FROM workspaces WHERE created_by = ANY($1::uuid[]) AND id <> $2`, [
    [ownerId, memberId],
    workspaceId,
  ])

  await client.query('DELETE FROM comments WHERE workspace_id = $1', [workspaceId])
  await client.query('DELETE FROM task_events WHERE workspace_id = $1', [workspaceId])
  await client.query('DELETE FROM tasks WHERE workspace_id = $1', [workspaceId])
  await client.query('DELETE FROM memberships WHERE workspace_id = $1', [workspaceId])
  await client.query('INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1, $2, $3), ($1, $4, $5)', [
    workspaceId,
    ownerId,
    'owner',
    memberId,
    'member',
  ])

  const tasks = [
    ['Repair the north fence', 'Six posts, one rail. Timber ordered from the co-op.', 'today', 'high'],
    ['Label the seed trays', 'Tomato, chilli, basil. Write the sowing date on each label.', 'today', 'normal'],
    ['Chase the water bill', 'The meter reading looks wrong for November.', 'backlog', 'high'],
    ['Order compost', 'Two bags of peat-free, one of grit.', 'backlog', 'normal'],
    ['Photograph the greenhouse', 'Before and after the new panes go in.', 'backlog', 'low'],
    ['Clear the shed', 'Done on Sunday, took the whole afternoon.', 'done', 'low'],
  ]

  const inserted = []
  for (const [index, [title, notes, status, priority]] of tasks.entries()) {
    const { rows } = await client.query(
      `INSERT INTO tasks (workspace_id, title, notes, status, priority, position, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
       RETURNING id`,
      [workspaceId, title, notes, status, priority, index, ownerId],
    )
    inserted.push({ id: rows[0].id, title, status })
    await client.query(
      `INSERT INTO task_events (workspace_id, task_id, actor_id, kind, payload)
       VALUES ($1, $2, $3, 'created', $4)`,
      [workspaceId, rows[0].id, ownerId, JSON.stringify({ title, status })],
    )
  }

  const fence = inserted[0]
  await client.query(
    `INSERT INTO comments (workspace_id, task_id, author_id, body) VALUES ($1, $2, $3, $4), ($1, $2, $5, $6)`,
    [
      workspaceId,
      fence.id,
      ownerId,
      'Co-op has the posts in stock, I will collect them Thursday.',
      memberId,
      'I can help on Saturday morning if the weather holds.',
    ],
  )

  console.log(
    JSON.stringify({
      seeded: true,
      workspaceId,
      tasks: inserted.length,
      users: [OWNER_EMAIL, MEMBER_EMAIL],
      password: DEMO_PASSWORD,
    }),
  )
} finally {
  await client.end()
}
