import { readFile } from 'node:fs/promises'
import { Client } from 'pg'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is required')
  process.exit(1)
}

const sql = await readFile(new URL('../server/schema.sql', import.meta.url), 'utf8')
const client = new Client({ connectionString: url })
await client.connect()
try {
  await client.query(sql)
  const { rows } = await client.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`,
  )
  console.log('migrated:', rows.map((r) => r.table_name).join(', '))
} finally {
  await client.end()
}
