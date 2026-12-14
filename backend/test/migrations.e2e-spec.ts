import { createTestSchema, dropTestSchema, sql } from './support/database'

/** Conventions every migration in migrations/sql has to follow. */
describe('migrations', () => {
  let schema: string

  beforeAll(async () => {
    schema = await createTestSchema()
  })

  afterAll(async () => {
    await dropTestSchema(schema)
  })

  it('comment every table and every column', async () => {
    const { rows } = await sql(
      schema,
      `SELECT c.relname AS table, a.attname AS column, col_description(c.oid, a.attnum) AS comment,
              obj_description(c.oid, 'pg_class') AS table_comment
         FROM pg_attribute a
         JOIN pg_class c ON c.oid = a.attrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = $1 AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped`,
      [schema],
    )
    expect(rows.length).toBeGreaterThan(0)
    const missing = rows
      .filter((row) => !row.comment || !row.table_comment)
      .map((row) => (row.table_comment ? `${row.table}.${row.column}` : row.table))
    expect([...new Set(missing)]).toEqual([])
  })
})
