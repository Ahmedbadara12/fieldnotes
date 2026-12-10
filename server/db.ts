import { Pool } from 'pg'

/** Minimal query interface so the same SQL runs on pg (production) and PGlite (tests). */
export interface Queryable {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>
}

let pool: Pool | null = null

export function createPgDb(connectionString: string): Queryable {
  const needsSsl = /sslmode=require/.test(connectionString)
  const created = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  })
  return created as unknown as Queryable
}

export function getDb(): Queryable {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  if (!pool) pool = createPgDb(url) as unknown as Pool
  return pool as unknown as Queryable
}

export async function withTransaction<T>(db: Queryable, fn: (tx: Queryable) => Promise<T>): Promise<T> {
  await db.query('BEGIN')
  try {
    const result = await fn(db)
    await db.query('COMMIT')
    return result
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  }
}
