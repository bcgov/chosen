import { randomBytes } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { Client } from 'pg'

const MIGRATIONS_DIR = path.resolve(__dirname, '../../../migrations/sql')

/** Connection settings, read the same way DatabaseModule reads them. */
export function connectionSettings() {
  return {
    host: process.env.POSTGRES_HOST || 'localhost',
    port: Number.parseInt(process.env.POSTGRES_PORT || '5432', 10),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || 'default',
    database: process.env.POSTGRES_DATABASE || 'postgres',
  }
}

// V1.1.0 sorts after V1.0.10 by version, not by string, as Flyway sorts them.
function versionOf(file: string): number[] {
  return (/^V([\d.]+)__/.exec(file)?.[1] ?? '').split('.').map(Number)
}

function byVersion(a: string, b: string): number {
  const [va, vb] = [versionOf(a), versionOf(b)]
  for (let i = 0; i < Math.max(va.length, vb.length); i++) {
    const diff = (va[i] ?? 0) - (vb[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

/**
 * Creates a throwaway schema and applies every Flyway migration to it, as Flyway would with
 * that schema as its default. Each test file gets its own, so files can run in parallel.
 *
 * @returns the schema's name; pass it to {@link dropTestSchema} when done
 */
export async function createTestSchema(): Promise<string> {
  const schema = `test_${randomBytes(6).toString('hex')}`
  const client = new Client(connectionSettings())
  await client.connect()
  try {
    await client.query(`CREATE SCHEMA ${schema}`)
    await client.query(`SET search_path TO ${schema}`)
    const files = readdirSync(MIGRATIONS_DIR)
      .filter((file) => /^V[\d.]+__.*\.sql$/.test(file))
      .sort(byVersion)
    for (const file of files) {
      await client.query(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'))
    }
  } finally {
    await client.end()
  }
  return schema
}

export async function dropTestSchema(schema: string): Promise<void> {
  const client = new Client(connectionSettings())
  await client.connect()
  try {
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`)
  } finally {
    await client.end()
  }
}

/** Runs SQL in the test schema, for setting up rows the API can't create yet. */
export async function sql(schema: string, text: string, values: unknown[] = []) {
  const client = new Client(connectionSettings())
  await client.connect()
  try {
    await client.query(`SET search_path TO ${schema}`)
    return await client.query(text, values)
  } finally {
    await client.end()
  }
}
